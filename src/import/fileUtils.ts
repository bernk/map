export const hasExtension = (file: File, ...exts: string[]) =>
  exts.some((e) => file.name.toLowerCase().endsWith(e));
