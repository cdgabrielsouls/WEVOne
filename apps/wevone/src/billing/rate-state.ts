export function isDuesRateSaved(defaultAmountCentavos: number | undefined, draft: string) {
  if (defaultAmountCentavos === undefined || draft.trim() === '') return false
  const amount = Number(draft)
  return Number.isFinite(amount) && Math.round(amount * 100) === defaultAmountCentavos
}
