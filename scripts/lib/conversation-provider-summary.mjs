// Pi normalizes public summaries and raw thinking into one stream. Observe the
// original public field on the DSH request without modifying ordinary SDK events.
const observer = 'Symbol.for("ework.public-model-summary")'

function insert(source, anchor, replacement) {
 const installed = source.split(replacement)
 if (installed.length === 2 && installed.join(anchor).split(anchor).length === 2) return source
 if (installed.length !== 1 || source.split(anchor).length !== 2) throw Error('Provider summary SDK anchor drifted: ' + anchor.slice(0,90))
 return source.replace(anchor, replacement)
}

export function patchAdapterPublicSummary(source) {
 const anchor='const iterator = toStreamChunks(snapshot.models.streamSimple(model, context, {'
 return insert(source,anchor,`/* ework:adapter-public-summary:v1 */
				if (typeof options[${observer}] === "function") Object.defineProperty(context, ${observer}, {value: options[${observer}]});
				`+anchor)
}

export function patchCompletionPublicSummary(source) {
 const anchor='                if (choice.delta) {'
 return insert(source,anchor,anchor+`
                    /* ework:completion-public-summary:v1 */
                    if (typeof choice.delta.reasoning_summary_text === "string" && choice.delta.reasoning_summary_text &&
                        !choice.delta.redacted && !choice.delta.hidden && !choice.delta.internal && (choice.delta.visibility == null || choice.delta.visibility === "public")) {
                        context[${observer}]?.("0:0", choice.delta.reasoning_summary_text);
                    }`)
}

export function patchResponsesSummaryContext(source) {
 const anchor='await processResponsesStream(openaiStream, output, stream, model, {'
 return insert(source,anchor,anchor+`
                [${observer}]: context[${observer}],`)
}

export function patchResponsesPublicSummary(source) {
 const anchor='else if (event.type === "response.reasoning_summary_text.delta") {\n            const slot = getSlot(event.output_index, "thinking");\n            if (!slot)\n                continue;'
 return insert(source,anchor,anchor+`
            /* ework:responses-public-summary:v1 */
            if (typeof event.delta === "string" && event.delta && !event.redacted && !event.hidden && !event.internal && (event.visibility == null || event.visibility === "public")) {
                options?.[${observer}]?.(event.output_index + ":" + (event.summary_index ?? 0), event.delta);
            }`)
}
