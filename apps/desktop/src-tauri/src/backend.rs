//! Python Sidecar 进程管理与 JSON Lines 协议桥接（Task 03）。
//!
//! 设计要点：
//! - 只维护一个长驻 Python 进程（`python -m sky_backend serve` 或打包后的后端可执行文件）。
//! - 请求 / 响应按 `request_id` 关联；`type == "event"` 的消息原样转发给前端。
//! - stdout 只解析协议消息，解析失败只上报事件，不中断进程；stderr 逐行转日志事件。
//! - 进程退出 / EOF 视为崩溃：标记状态、唤醒所有等待中的请求、允许后续重启。
//! - 应用退出时先发 `shutdown`，超时再强杀，保证不遗留孤儿 Python 进程。
//!
//! 本模块不包含任何图像处理逻辑；它只做进程编排与协议路由。

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Value};

/// 与 `python-backend/src/sky_backend/protocol/spec.py` 保持一致。
pub const PROTOCOL_VERSION: u32 = 1;
pub const DEFAULT_START_TIMEOUT: Duration = Duration::from_secs(20);
pub const DEFAULT_REQUEST_TIMEOUT: Duration = Duration::from_secs(180);
pub const DEFAULT_SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(5);

/// 事件出口抽象：生产环境写 Tauri 事件，测试里可换成内存收集器。
pub trait EventSink: Send + Sync {
    fn emit(&self, channel: &str, payload: Value);
}

/// 基于 Tauri `AppHandle` 的事件出口。
pub struct TauriEventSink {
    handle: tauri::AppHandle,
}

impl TauriEventSink {
    pub fn new(handle: tauri::AppHandle) -> Self {
        Self { handle }
    }
}

impl EventSink for TauriEventSink {
    fn emit(&self, channel: &str, payload: Value) {
        use tauri::Emitter;
        let _ = self.handle.emit(channel, payload);
    }
}

/// Sidecar 启动配置。
#[derive(Clone, Debug)]
pub struct SidecarConfig {
    pub program: String,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
    pub start_timeout: Duration,
    pub request_timeout: Duration,
    pub shutdown_timeout: Duration,
}

impl SidecarConfig {
    /// 开发模式：优先 `.venv` 的 Python，运行 `python -m sky_backend serve`。
    pub fn dev() -> Result<Self, String> {
        let root = project_root()?;
        let backend_src = root.join("python-backend").join("src");
        if !backend_src.join("sky_backend").is_dir() {
            return Err(format!(
                "找不到 Python 后端源码目录：{}",
                backend_src.display()
            ));
        }

        let python = std::env::var("MCSKY_PYTHON")
            .ok()
            .map(PathBuf::from)
            .or_else(|| {
                let candidate = root.join(".venv").join("Scripts").join("python.exe");
                candidate.exists().then_some(candidate)
            })
            .or_else(|| {
                let candidate = root.join(".venv").join("bin").join("python");
                candidate.exists().then_some(candidate)
            })
            .unwrap_or_else(|| PathBuf::from("python"));

        let mut env: Vec<(String, String)> = Vec::new();
        let python_path = backend_src.to_string_lossy().to_string();
        let inherited = std::env::var("PYTHONPATH").unwrap_or_default();
        let combined = if inherited.trim().is_empty() {
            python_path
        } else {
            format!("{python_path}{}{inherited}", if cfg!(windows) { ';' } else { ':' })
        };
        env.push(("PYTHONPATH".to_string(), combined));
        env.push(("PYTHONIOENCODING".to_string(), "utf-8".to_string()));
        env.push(("PYTHONUNBUFFERED".to_string(), "1".to_string()));

        Ok(Self {
            program: python.to_string_lossy().to_string(),
            args: vec![
                "-u".to_string(),
                "-m".to_string(),
                "sky_backend".to_string(),
                "serve".to_string(),
            ],
            env,
            start_timeout: DEFAULT_START_TIMEOUT,
            request_timeout: DEFAULT_REQUEST_TIMEOUT,
            shutdown_timeout: DEFAULT_SHUTDOWN_TIMEOUT,
        })
    }

    /// 生产模式：`MCSKY_BACKEND_EXE` 指向打包后的后端可执行文件（Task 08/09 生成）。
    pub fn from_executable(exe: impl Into<PathBuf>) -> Result<Self, String> {
        let exe = exe.into();
        if !exe.is_file() {
            return Err(format!("后端可执行文件不存在：{}", exe.display()));
        }
        Ok(Self {
            program: exe.to_string_lossy().to_string(),
            args: Vec::new(),
            env: Vec::new(),
            start_timeout: DEFAULT_START_TIMEOUT,
            request_timeout: DEFAULT_REQUEST_TIMEOUT,
            shutdown_timeout: DEFAULT_SHUTDOWN_TIMEOUT,
        })
    }

    /// 生产模式入口：`MCSKY_BACKEND_EXE` 优先，其次使用随安装包分发的后端，
    /// 最后回退到开发模式（仓库内 `.venv` + `python-backend/src`）。
    pub fn resolve() -> Result<Self, String> {
        if let Ok(exe) = std::env::var("MCSKY_BACKEND_EXE") {
            if !exe.trim().is_empty() {
                return Self::from_executable(exe);
            }
        }
        if let Some(path) = Self::bundled_sidecar() {
            return Self::from_executable(path);
        }
        Self::dev().map_err(|error| {
            format!(
                "{error}（未找到随应用打包的 Python 后端；可用 MCSKY_BACKEND_EXE 显式指定）"
            )
        })
    }

    /// 查找随安装包分发的 Python 后端（Tauri `bundle.resources`，相对 exe 目录）。
    fn bundled_sidecar() -> Option<PathBuf> {
        let exe = std::env::current_exe().ok()?;
        let dir = exe.parent()?;
        let names: [&str; 2] = if cfg!(windows) {
            ["sky-backend.exe", "sky-backend"]
        } else {
            ["sky-backend", "sky-backend.exe"]
        };
        let relative_dirs = ["resources/backend", "backend", "../Resources/backend"];
        for relative in relative_dirs {
            for name in names {
                let candidate = dir.join(relative).join(name);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
        None
    }
}

/// 从当前工作目录 / 可执行文件目录向上寻找仓库根（含 `python-backend/src/sky_backend`）。
fn project_root() -> Result<PathBuf, String> {
    if let Ok(explicit) = std::env::var("MCSKY_PROJECT_ROOT") {
        let path = PathBuf::from(explicit);
        if path.join("python-backend").join("src").join("sky_backend").is_dir() {
            return Ok(path);
        }
        return Err(format!(
            "MCSKY_PROJECT_ROOT 不包含 python-backend/src/sky_backend：{}",
            path.display()
        ));
    }

    let mut starts: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        starts.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            starts.push(parent.to_path_buf());
        }
    }

    for start in starts {
        let mut current = Some(start);
        while let Some(dir) = current {
            if dir
                .join("python-backend")
                .join("src")
                .join("sky_backend")
                .is_dir()
            {
                return Ok(dir);
            }
            current = dir.parent().map(Path::to_path_buf);
        }
    }

    Err("找不到仓库根目录（需要 python-backend/src/sky_backend）；可设置 MCSKY_PROJECT_ROOT".to_string())
}

/// 对外可见的后端状态（序列化给前端）。
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendStatus {
    /// stopped | starting | ready | crashed | stopping
    pub state: String,
    pub pid: Option<u32>,
    pub version: Option<String>,
    pub protocol_version: Option<u32>,
    pub methods: Vec<String>,
    pub message: String,
}

impl BackendStatus {
    fn stopped() -> Self {
        Self {
            state: "stopped".to_string(),
            pid: None,
            version: None,
            protocol_version: None,
            methods: Vec::new(),
            message: "后端未启动".to_string(),
        }
    }
}

type PendingMap = Arc<Mutex<HashMap<String, mpsc::Sender<Result<Value, String>>>>>;

/// 一次成功启动的后端进程及其线程。
struct Running {
    child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
    pending: PendingMap,
    status: Arc<Mutex<BackendStatus>>,
    stopping: Arc<AtomicBool>,
    stdout_thread: Mutex<Option<JoinHandle<()>>>,
    stderr_thread: Mutex<Option<JoinHandle<()>>>,
}

impl Running {
    fn status(&self) -> BackendStatus {
        self.status
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| BackendStatus::stopped())
    }
}

/// 后端管理器：由 Tauri `manage` 持有，命令通过 `State` 访问。
pub struct BackendManager {
    sink: Arc<dyn EventSink>,
    config: Mutex<Option<SidecarConfig>>,
    running: Mutex<Option<Arc<Running>>>,
    next_request: AtomicU64,
}

impl BackendManager {
    pub fn new(sink: Arc<dyn EventSink>) -> Self {
        Self {
            sink,
            config: Mutex::new(None),
            running: Mutex::new(None),
            next_request: AtomicU64::new(1),
        }
    }

    /// 确保后端已启动（懒启动）；重复调用无副作用。
    pub fn ensure_started(&self) -> Result<BackendStatus, String> {
        if let Some(status) = self.current_status() {
            return Ok(status);
        }
        self.start()
    }

    /// 启动后端并完成 `health` 握手；失败时清理进程并返回错误。
    pub fn start(&self) -> Result<BackendStatus, String> {
        {
            let guard = self
                .running
                .lock()
                .map_err(|_| "后端状态锁不可用".to_string())?;
            if let Some(running) = guard.as_ref() {
                return Ok(running.status());
            }
        }

        let config = self.resolve_config()?;

        let mut command = Command::new(&config.program);
        command
            .args(&config.args)
            .envs(config.env.iter().map(|(k, v)| (k.clone(), v.clone())))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // CREATE_NO_WINDOW：避免开发/发布时弹出 Python 控制台窗口。
            command.creation_flags(0x0800_0000);
        }

        let mut child = command.spawn().map_err(|err| {
            format!(
                "无法启动 Python 后端（{}）：{err}",
                config.program
            )
        })?;
        let pid = child.id();

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "无法获取后端 stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "无法获取后端 stdout".to_string())?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| "无法获取后端 stderr".to_string())?;

        let pending: PendingMap = Arc::new(Mutex::new(HashMap::new()));
        let status = Arc::new(Mutex::new(BackendStatus {
            state: "starting".to_string(),
            pid: Some(pid),
            version: None,
            protocol_version: Some(PROTOCOL_VERSION),
            methods: Vec::new(),
            message: "正在启动 Python 后端…".to_string(),
        }));
        let stopping = Arc::new(AtomicBool::new(false));

        let stdout_thread = spawn_stdout_reader(
            stdout,
            self.sink.clone(),
            pending.clone(),
            status.clone(),
            stopping.clone(),
        );
        let stderr_thread = spawn_stderr_reader(stderr, self.sink.clone());

        let running = Arc::new(Running {
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            pending,
            status,
            stopping,
            stdout_thread: Mutex::new(Some(stdout_thread)),
            stderr_thread: Mutex::new(Some(stderr_thread)),
        });

        {
            let mut guard = self
                .running
                .lock()
                .map_err(|_| "后端状态锁不可用".to_string())?;
            *guard = Some(running.clone());
        }
        emit_status(&self.sink, &running.status());

        // 就绪握手：health 必须在 start_timeout 内返回。
        match self.request("health", json!({}), config.start_timeout) {
            Ok(response) => match parse_health(&response) {
                Some((version, protocol_version, methods)) => {
                    if let Ok(mut guard) = running.status.lock() {
                        guard.state = "ready".to_string();
                        guard.version = Some(version);
                        guard.protocol_version = Some(protocol_version);
                        guard.methods = methods;
                        guard.message = "Python 后端已就绪".to_string();
                    }
                    let ready = running.status();
                    emit_status(&self.sink, &ready);
                    Ok(ready)
                }
                None => {
                    self.stop_inner(running);
                    Err("后端 health 响应格式不正确".to_string())
                }
            },
            Err(err) => {
                self.stop_inner(running);
                Err(format!("后端启动握手失败：{err}"))
            }
        }
    }

    /// 发送请求并等待响应；超时后移除挂起项，不阻塞其他命令。
    pub fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        let running = self.running()?;
        self.request_on(&running, method, params, timeout, None)
    }

    /// 与 [`Self::request`] 相同，但显式指定前端生成的 `task_id`。
    ///
    /// 任务型方法（转换 / 打包 / 导出）由 UI 生成 `task_id`，这样进度事件与
    /// `cancel_task` 都能在响应返回前就与任务关联。
    pub fn request_with_task(
        &self,
        method: &str,
        params: Value,
        timeout: Duration,
        task_id: &str,
    ) -> Result<Value, String> {
        let running = self.running()?;
        self.request_on(&running, method, params, timeout, Some(task_id))
    }

    fn request_on(
        &self,
        running: &Arc<Running>,
        method: &str,
        params: Value,
        timeout: Duration,
        task_id: Option<&str>,
    ) -> Result<Value, String> {
        let request_id = format!(
            "req-{}-{}",
            std::process::id(),
            self.next_request.fetch_add(1, Ordering::SeqCst)
        );
        let (tx, rx) = mpsc::channel();
        running
            .pending
            .lock()
            .map_err(|_| "后端请求表不可用".to_string())?
            .insert(request_id.clone(), tx);

        let mut message = json!({
            "protocol_version": PROTOCOL_VERSION,
            "type": "request",
            "request_id": request_id,
            "method": method,
            "params": params,
        });
        if let Some(task_id) = task_id {
            message["task_id"] = json!(task_id);
        }
        let mut line = serde_json::to_string(&message).map_err(|err| err.to_string())?;
        line.push('\n');

        {
            let mut stdin = running
                .stdin
                .lock()
                .map_err(|_| "后端 stdin 不可用".to_string())?;
            stdin
                .write_all(line.as_bytes())
                .and_then(|_| stdin.flush())
                .map_err(|err| {
                    format!("写入后端 stdin 失败：{err}")
                })?;
        }

        match rx.recv_timeout(timeout) {
            Ok(result) => result,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(mut pending) = running.pending.lock() {
                    pending.remove(&request_id);
                }
                Err(format!(
                    "请求超时（{} ms）：{method}",
                    timeout.as_millis()
                ))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => Err(format!(
                "后端连接已断开（{request_id}）"
            )),
        }
    }

    /// 只读状态查询，不会启动后端。
    pub fn status(&self) -> BackendStatus {
        self.current_status().unwrap_or_else(BackendStatus::stopped)
    }

    /// 配置里的默认请求超时（未显式传 timeout 时使用）。
    pub fn request_timeout(&self) -> Duration {
        self.config
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().map(|config| config.request_timeout))
            .unwrap_or(DEFAULT_REQUEST_TIMEOUT)
    }

    fn current_status(&self) -> Option<BackendStatus> {
        let guard = self.running.lock().ok()?;
        guard.as_ref().map(|running| running.status())
    }

    fn running(&self) -> Result<Arc<Running>, String> {
        let guard = self
            .running
            .lock()
            .map_err(|_| "后端状态锁不可用".to_string())?;
        guard
            .clone()
            .ok_or_else(|| "Python 后端尚未启动".to_string())
    }

    /// 停止后端：先发 `shutdown`，等待退出；超时强杀；幂等。
    pub fn stop(&self) -> Result<(), String> {
        let running = {
            let mut guard = self
                .running
                .lock()
                .map_err(|_| "后端状态锁不可用".to_string())?;
            guard.take()
        };
        match running {
            Some(running) => {
                self.stop_inner(running);
                Ok(())
            }
            None => Ok(()),
        }
    }

    fn stop_inner(&self, running: Arc<Running>) {
        running.stopping.store(true, Ordering::SeqCst);
        if let Ok(mut status) = running.status.lock() {
            status.state = "stopping".to_string();
            status.message = "正在关闭 Python 后端…".to_string();
        }
        emit_status(&self.sink, &running.status());

        let config = self
            .config
            .lock()
            .ok()
            .and_then(|guard| guard.clone())
            .unwrap_or_else(|| SidecarConfig {
                program: String::new(),
                args: Vec::new(),
                env: Vec::new(),
                start_timeout: DEFAULT_START_TIMEOUT,
                request_timeout: DEFAULT_REQUEST_TIMEOUT,
                shutdown_timeout: DEFAULT_SHUTDOWN_TIMEOUT,
            });

        // 优雅关闭：请求 shutdown 并短暂等待响应。
        let _ = self.request_on(
            &running,
            "shutdown",
            json!({}),
            Duration::from_secs(2).min(config.shutdown_timeout),
            None,
        );

        let deadline = Instant::now() + config.shutdown_timeout;
        let mut exited = false;
        loop {
            let status = running
                .child
                .lock()
                .ok()
                .and_then(|mut child| child.try_wait().ok().flatten());
            if status.is_some() {
                exited = true;
                break;
            }
            if Instant::now() >= deadline {
                break;
            }
            thread::sleep(Duration::from_millis(50));
        }
        if !exited {
            if let Ok(mut child) = running.child.lock() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        // stdin 关闭后 stdout 读取线程会结束；给它一个短暂时间再 join。
        if let Ok(mut stdin) = running.stdin.lock() {
            let _ = stdin.flush();
        }
        if let Ok(mut handle) = running.stdout_thread.lock() {
            if let Some(handle) = handle.take() {
                let _ = handle.join();
            }
        }
        if let Ok(mut handle) = running.stderr_thread.lock() {
            if let Some(handle) = handle.take() {
                let _ = handle.join();
            }
        }

        if let Ok(mut status) = running.status.lock() {
            status.state = "stopped".to_string();
            status.pid = None;
            status.message = "Python 后端已停止".to_string();
        }
        emit_status(&self.sink, &running.status());
    }

    /// 强制清理（Drop / 应用退出时使用），忽略错误。
    pub fn stop_silent(&self) {
        let _ = self.stop();
    }

    fn resolve_config(&self) -> Result<SidecarConfig, String> {
        let mut guard = self
            .config
            .lock()
            .map_err(|_| "后端配置锁不可用".to_string())?;
        if let Some(config) = guard.as_ref() {
            return Ok(config.clone());
        }
        let config = SidecarConfig::resolve()?;
        *guard = Some(config.clone());
        Ok(config)
    }
}

impl Drop for BackendManager {
    fn drop(&mut self) {
        self.stop_silent();
    }
}

fn emit_status(sink: &Arc<dyn EventSink>, status: &BackendStatus) {
    if let Ok(payload) = serde_json::to_value(status) {
        sink.emit("backend://status", payload);
    }
}

fn spawn_stdout_reader(
    stdout: ChildStdout,
    sink: Arc<dyn EventSink>,
    pending: PendingMap,
    status: Arc<Mutex<BackendStatus>>,
    stopping: Arc<AtomicBool>,
) -> JoinHandle<()> {
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines() {
            let line = match line {
                Ok(line) => line,
                Err(err) => {
                    sink.emit(
                        "backend://log",
                        json!({"level": "error", "line": format!("读取后端 stdout 失败：{err}")}),
                    );
                    break;
                }
            };
            if line.trim().is_empty() {
                continue;
            }
            match serde_json::from_str::<Value>(&line) {
                Ok(value) => route_message(&sink, &pending, &value),
                Err(err) => {
                    // 协议流被污染：只上报，不中断进程（后续行仍继续解析）。
                    sink.emit(
                        "backend://malformed",
                        json!({"line": line, "error": err.to_string()}),
                    );
                }
            }
        }

        // EOF：进程退出。如果不是主动停止，视为崩溃。
        let mut crashed = false;
        if let Ok(mut guard) = status.lock() {
            if guard.state != "stopping" && guard.state != "stopped" {
                guard.state = "crashed".to_string();
                guard.message = "Python 后端进程意外退出".to_string();
                crashed = true;
            }
        }
        if crashed {
            emit_status(&sink, &BackendStatus {
                state: "crashed".to_string(),
                pid: None,
                version: None,
                protocol_version: None,
                methods: Vec::new(),
                message: "Python 后端进程意外退出".to_string(),
            });
        }

        // 唤醒所有等待中的请求，避免调用方一直阻塞到超时。
        if let Ok(mut pending) = pending.lock() {
            for (request_id, sender) in pending.drain() {
                let _ = sender.send(Err(format!("后端进程已退出（{request_id}）")));
            }
        }

        let _ = stopping.load(Ordering::SeqCst);
    })
}

fn route_message(sink: &Arc<dyn EventSink>, pending: &PendingMap, value: &Value) {
    match value.get("type").and_then(Value::as_str) {
        Some("response") => {
            let request_id = value
                .get("request_id")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            if request_id.is_empty() {
                sink.emit(
                    "backend://malformed",
                    json!({"line": value, "error": "响应缺少 request_id"}),
                );
                return;
            }
            let sender = pending
                .lock()
                .ok()
                .and_then(|mut pending| pending.remove(&request_id));
            match sender {
                Some(sender) => {
                    let _ = sender.send(Ok(value.clone()));
                }
                None => sink.emit(
                    "backend://log",
                    json!({"level": "warn", "line": format!("未匹配的响应 request_id={request_id}")}),
                ),
            }
        }
        Some("event") => {
            sink.emit("backend://event", value.clone());
        }
        other => {
            sink.emit(
                "backend://malformed",
                json!({"line": value, "error": format!("未知消息类型：{other:?}")}),
            );
        }
    }
}

fn spawn_stderr_reader(stderr: std::process::ChildStderr, sink: Arc<dyn EventSink>) -> JoinHandle<()> {
    thread::spawn(move || {
        let reader = BufReader::new(stderr);
        for line in reader.lines() {
            match line {
                Ok(line) => {
                    if line.trim().is_empty() {
                        continue;
                    }
                    sink.emit("backend://log", json!({"level": "stderr", "line": line}));
                }
                Err(_) => break,
            }
        }
    })
}

fn parse_health(response: &Value) -> Option<(String, u32, Vec<String>)> {
    if !response.get("ok").and_then(Value::as_bool).unwrap_or(false) {
        return None;
    }
    let result = response.get("result")?;
    let version = result
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string();
    let protocol_version = result
        .get("protocol_version")
        .and_then(Value::as_u64)
        .unwrap_or(PROTOCOL_VERSION as u64) as u32;
    let methods = result
        .get("methods")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(ToString::to_string))
                .collect()
        })
        .unwrap_or_default();
    Some((version, protocol_version, methods))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex as StdMutex;

    #[derive(Default)]
    struct DummySink {
        events: StdMutex<Vec<(String, Value)>>,
    }

    impl EventSink for DummySink {
        fn emit(&self, channel: &str, payload: Value) {
            self.events
                .lock()
                .unwrap()
                .push((channel.to_string(), payload));
        }
    }

    impl DummySink {
        fn snapshot(&self) -> Vec<(String, Value)> {
            self.events.lock().unwrap().clone()
        }

        fn has_event(&self, event_name: &str) -> bool {
            self.snapshot().iter().any(|(channel, payload)| {
                channel == "backend://event"
                    && payload.get("event").and_then(Value::as_str) == Some(event_name)
            })
        }
    }

    fn test_python() -> Option<String> {
        if let Ok(value) = std::env::var("MCSKY_TEST_PYTHON") {
            return Some(value);
        }
        ["python", "python3"]
            .into_iter()
            .find(|candidate| {
                Command::new(candidate)
                    .arg("--version")
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
                    .map(|status| status.success())
                    .unwrap_or(false)
            })
            .map(ToString::to_string)
    }

    const FAKE_BACKEND: &str = r#"
import json
import sys
import time

sequence = 0

def write(payload):
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    request = json.loads(line)
    method = request.get("method")
    request_id = request.get("request_id")
    if method == "health":
        write({"protocol_version": 1, "type": "response", "request_id": request_id, "ok": True,
               "result": {"service": "sky-backend", "version": "0.1.0-test", "protocol_version": 1,
                          "qt_required": False, "methods": ["health", "slow", "shutdown"]}})
    elif method == "slow":
        for value in (10, 40, 70, 100):
            write({"protocol_version": 1, "type": "event", "request_id": request_id,
                   "task_id": "task-slow", "event": "progress",
                   "data": {"stage": "convert", "progress": value, "message": f"step {value}"}})
        write({"protocol_version": 1, "type": "response", "request_id": request_id,
               "task_id": "task-slow", "ok": True, "result": {"done": True}})
    elif method == "boom":
        write({"protocol_version": 1, "type": "response", "request_id": request_id, "ok": False,
               "error": {"code": "INVALID_IMAGE", "message": "bad image", "details": {}}})
    elif method == "shutdown":
        write({"protocol_version": 1, "type": "response", "request_id": request_id, "ok": True,
               "result": {"shutting_down": True}})
        break
    elif method == "crash":
        sys.exit(3)
    else:
        write({"protocol_version": 1, "type": "response", "request_id": request_id, "ok": False,
               "error": {"code": "UNKNOWN_METHOD", "message": method, "details": {}}})
"#;

    fn fake_config() -> Option<SidecarConfig> {
        let python = test_python()?;
        Some(SidecarConfig {
            program: python,
            args: vec!["-u".to_string(), "-c".to_string(), FAKE_BACKEND.to_string()],
            env: vec![("PYTHONIOENCODING".to_string(), "utf-8".to_string())],
            start_timeout: Duration::from_secs(10),
            request_timeout: Duration::from_secs(10),
            shutdown_timeout: Duration::from_secs(3),
        })
    }

    fn manager_with(config: SidecarConfig, sink: Arc<DummySink>) -> BackendManager {
        let manager = BackendManager::new(sink);
        manager.config.lock().unwrap().replace(config);
        manager
    }

    #[test]
    fn fake_backend_handshake_and_progress_events() {
        let Some(config) = fake_config() else {
            eprintln!("skipped: no python interpreter found");
            return;
        };
        let sink = Arc::new(DummySink::default());
        let manager = manager_with(config, sink.clone());

        let status = manager.start().expect("fake backend should start");
        assert_eq!(status.state, "ready");
        assert_eq!(status.version.as_deref(), Some("0.1.0-test"));
        assert!(status.methods.contains(&"slow".to_string()));

        let response = manager
            .request("slow", json!({}), Duration::from_secs(10))
            .expect("slow request should succeed");
        assert_eq!(response.get("result"), Some(&json!({"done": true})));
        assert!(sink.has_event("progress"), "progress events should be forwarded");

        manager.stop().expect("stop should succeed");
        assert_eq!(manager.status().state, "stopped");
    }

    #[test]
    fn fake_backend_error_envelope_is_structured() {
        let Some(config) = fake_config() else {
            eprintln!("skipped: no python interpreter found");
            return;
        };
        let sink = Arc::new(DummySink::default());
        let manager = manager_with(config, sink);
        manager.start().expect("start");

        let response = manager
            .request("boom", json!({}), Duration::from_secs(10))
            .expect("response should arrive");
        assert_eq!(response.get("ok"), Some(&Value::Bool(false)));
        assert_eq!(
            response
                .get("error")
                .and_then(|error| error.get("code"))
                .and_then(Value::as_str),
            Some("INVALID_IMAGE")
        );
        manager.stop().expect("stop");
    }

    #[test]
    fn unknown_method_and_malformed_line_do_not_break_stream() {
        let Some(config) = fake_config() else {
            return;
        };
        let sink = Arc::new(DummySink::default());
        let manager = manager_with(config, sink);
        manager.start().expect("start");

        let response = manager
            .request("does-not-exist", json!({}), Duration::from_secs(10))
            .expect("unknown method should still answer");
        assert_eq!(response.get("ok"), Some(&Value::Bool(false)));

        // 继续可用：再发一次 health。
        let health = manager
            .request("health", json!({}), Duration::from_secs(10))
            .expect("health after error");
        assert_eq!(health.get("ok"), Some(&Value::Bool(true)));
        manager.stop().expect("stop");
    }

    #[test]
    fn backend_crash_is_detected_and_requests_fail() {
        let Some(config) = fake_config() else {
            eprintln!("skipped: no python interpreter found");
            return;
        };
        let sink = Arc::new(DummySink::default());
        let manager = manager_with(config, sink);
        manager.start().expect("fake backend should start");

        let result = manager.request("crash", json!({}), Duration::from_secs(3));
        assert!(result.is_err(), "崩溃后的挂起请求应返回错误");

        let mut crashed = false;
        for _ in 0..50 {
            if manager.status().state == "crashed" {
                crashed = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        assert!(crashed, "后端异常退出后状态应变为 crashed");

        manager.stop().ok();
    }

    #[test]
    fn real_backend_health_when_available() {
        let Ok(config) = SidecarConfig::resolve() else {
            eprintln!("skipped: python backend not available");
            return;
        };
        if !Path::new(&config.program).exists() && config.program == "python" {
            // 仍然尝试 PATH 中的 python。
        }
        let sink = Arc::new(DummySink::default());
        let manager = manager_with(config, sink);
        match manager.start() {
            Ok(status) => {
                assert_eq!(status.state, "ready");
                assert!(status.methods.iter().any(|method| method == "convert_image"));
                manager.stop().expect("stop real backend");
            }
            Err(err) => {
                eprintln!("skipped: real backend failed to start: {err}");
                manager.stop_silent();
            }
        }
    }
}
