// Число из сегмента пути (`/:id`) или NaN: формат и границы проверяет сервис (positiveId).
export function pathId(value: string): number {
  return /^\d+$/.test(value) ? Number(value) : NaN;
}
