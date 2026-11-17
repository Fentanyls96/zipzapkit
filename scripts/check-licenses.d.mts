export function allowedLicense(expression: unknown): boolean;
export function auditLicenses(): Promise<{ problems: string[]; checked: number }>;
