// Explicitly shared diary contributions cease to be public if the source is removed or hidden.
export const spotSourceVisible = `(NOT t.is_spot OR EXISTS (SELECT 1 FROM community_spots linked LEFT JOIN pins source ON source.id=linked.source_pin
  WHERE linked.pin=p.id AND (NOT linked.from_diary OR source.moderation_state<>'hidden')))`
