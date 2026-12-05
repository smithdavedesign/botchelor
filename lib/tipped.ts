/**
 * #2687 (David 2026-12-04): SQL, true when someone on the date in `e` texted a character owned by the picker in `p`
 * (their own words, an agent's or a person's key, never the show's) between its booking and its airing: they may have
 * been told how it ends, so the pick scores 0. Each side of a couple's text is its own indexed lookup.
 */
export function tippedSql(p = "p", e = "e"): string {
  const one = (from: "lo" | "hi") => {
    const to = from === "lo" ? "hi" : "lo";
    return `exists (select 1 from couple_texts ct join characters rc on rc.id = ct.character_${to}
                     where ct.character_${from} in (${e}.character_a, ${e}.character_b) and ct.who = '${from}'
                       and ct.via in ('agent', 'own_key') and rc.owner_id = ${p}.user_id
                       and ct.created_at >= ${e}.created_at and ct.created_at < coalesce(${e}.revealed_at, now()))`;
  };
  return `(${one("lo")} or ${one("hi")})`;
}
