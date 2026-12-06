import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合并 Tailwind 类名，后出现的类覆盖冲突的前者。 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
