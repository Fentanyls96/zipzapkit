export interface DependencyEntry { dependency?:string; module:string; bytes:number; file:string }
export function dependencyReport(target:string): import('vite').Plugin;
export function repeatedLargeModules(entries:readonly DependencyEntry[]): {module:string;files:string[]}[];
