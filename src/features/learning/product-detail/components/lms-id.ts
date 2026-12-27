/** Empty, or the numeric id of a course in the LMS. */
export const isLmsId = (text: string) => /^\d*$/.test(text.trim());
