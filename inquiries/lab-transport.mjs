// Bind as transport.mjs in the isolated preview. No external mail permissions.
export class EmailMessage {
 constructor(){throw Error("External mail disabled in preview")}
}
