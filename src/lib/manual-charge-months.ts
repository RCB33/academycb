/** The visible month is included without an extra confirmation click. */
export function selectedChargeMonths(month: string, additional: readonly string[]) {
    return [...new Set([...additional, month].filter(value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)))].sort()
}
