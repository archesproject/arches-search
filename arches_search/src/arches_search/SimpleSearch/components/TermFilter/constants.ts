// How long the search bar waits after the last keystroke before asking for
// suggestions. Shorter than AutoComplete's 300 ms default so the panel opens
// sooner, while still skipping a request for every letter of a fast typist.
export const SUGGESTION_REQUEST_DELAY_MILLISECONDS = 150;
export const SUGGESTION_DATATYPE_REFERENCE = "reference";
export const SUGGESTION_DATATYPE_STRING = "string";
