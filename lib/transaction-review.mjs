/** Compose a correction message without discarding the reviewer's notes.
 * @param {string} notes
 * @param {string[]} rejectedLabels
 * @returns {string}
 */
export function correctionReason(notes,rejectedLabels){
 const labels=[...new Set(rejectedLabels.map(label=>label.trim()).filter(Boolean))];
 const text=notes.trim();
 const documentNotes=labels.length?'Please review and correct these documents: '+labels.join('; ')+'.':'';
 return [text,documentNotes].filter(Boolean).join('\n\n');
}
