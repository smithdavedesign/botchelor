// The short version of a date (scripts/clips/short-film.mjs, 2026-12-28): the day's clip and the home page's loop, edited
// from the date's drawn scenes, faces and confessionals. What it plays, in what order and for how long; that every word
// is the date's own; that the home page's loop never gives the ending away; and that a date nothing was drawn for still
// gets a film of whoever is talking.
import { describe, expect, it } from "vitest";
import {
  actNameOf,
  beatLengths,
  captionHtml,
  captionTimes,
  confessionalsOf,
  endingFaces,
  excerpt,
  filmBeats,
  filmShots,
  HOLD,
  LOOP,
  loopPlan,
  pairHtml,
  pickMoments,
  placeConfessionals,
  revealHtml,
  sceneFor,
  sentenceAbout,
  SHORT,
  shortEdl,
  titleHtml,
} from "../scripts/clips/short-film.mjs";
import type { FilmDate } from "../scripts/clips/short-film.mjs";
import { sentences } from "../scripts/clips/episode-cut.mjs";
import { soundingPart } from "../scripts/clips/voice.mjs";

const shotsOf = (who: string, kinds: string[]) => Object.fromEntries(kinds.map((k) => [k, `/api/shots/${who}-${k}.webp`]));

const TEO_SAID = "Inés made me forget my own reflection for a full minute.";
const INES_SAID = "Teo held my elbow when the basket swayed, and I haven't decided yet whether that was charming or actually kind.";

/** A date of twelve lines in three acts: the best line is an answer (line 7), three scenes drawn, both filmed. */
const date: FilmDate = {
  id: "ep19",
  title: "Drifting over the open country",
  venue: "hot_air_balloon",
  ending: "second_date",
  why: "A 19th date: chemistry 70 and attraction 60 carried it.",
  share_path: "/episodes/ep19",
  date_number: 18,
  best_line: "Nobody has asked me what I'd plant next.",
  characters: [
    { id: "house-teo", name: "Teo Brandt", portrait: "/cast/teo.webp", shots: shotsOf("teo", ["smitten", "laughing", "rose", "glam", "confessional"]) },
    { id: "house-ines", name: "Inés Castellano", portrait: "/cast/ines.webp", shots: shotsOf("ines", ["laughing", "flustered", "confessional"]) },
  ],
  transcript: [
    { side: "a", act: 0, emotion: "smitten", dialogue: "There you are. I checked my reflection in the brass rail twice, and it still thinks I'm late." },
    { side: "b", act: 0, emotion: "delighted", dialogue: "Your reflection is right. Alameda survived the bus, barely." },
    { side: "a", act: 0, emotion: "warm", dialogue: "The pilot says the wind has ambitions." },
    { side: "b", act: 0, emotion: "flustered", dialogue: "So does my plane tree, and it's already nervous!" },
    { side: "a", act: 1, emotion: "playful", dialogue: "Take my elbow. This basket sways when it's happy." },
    { side: "b", act: 1, emotion: "earnest", dialogue: "Elbow taken. Someone keeps sending me letters about my trees." },
    { side: "a", act: 1, emotion: "warm", dialogue: "Then what would you plant next, if the letters stopped?" },
    { side: "b", act: 1, emotion: "smitten", dialogue: "Nobody has asked me what I'd plant next. Figs, along the whole roundabout, and I'd let people take them." },
    { side: "a", act: 2, emotion: "warm", dialogue: "I'd rather hold a bill you can't pay than admire a view I can't share." },
    { side: "b", act: 2, emotion: "charmed", dialogue: "Careful, it comes with municipal letterhead." },
    { side: "a", act: 2, emotion: "warm", dialogue: "Come up here again with me on Sunday?" },
    { side: "b", act: 2, emotion: "smitten", dialogue: "Sunday, then. Bring the fern." },
  ],
  scenes: ["act 1: First impressions. Teo greets Inés with a tease.", "act 2: The challenge. Teo offers his elbow.", "act 3: The decision. Teo asks for Sunday."],
  diary: [
    { character_id: "house-teo", line: `${TEO_SAID} I will deny that on camera.` },
    { character_id: "house-ines", line: INES_SAID },
  ],
  film: {
    scenes: [
      { src: "/api/date-film/s0/scene.webp", line_at: 0, caption: "Teo checks his reflection" },
      { src: "/api/date-film/s1/scene.webp", line_at: 4, caption: "Inés takes his elbow" },
      { src: "/api/date-film/s2/scene.webp", line_at: 8, caption: "They look at the letter" },
    ],
    confessionals: [
      { character_id: "house-teo", src: "/api/date-film/c0/clip.mp4", seconds: 5.06, line: TEO_SAID },
      { character_id: "house-ines", src: "/api/date-film/c1/clip.mp4", seconds: 5.4, line: INES_SAID },
    ],
  },
};

/** The same date with nothing drawn or filmed for it. */
const undrawn: FilmDate = { ...date, film: null };

const said = (e: FilmDate, line: number) => e.transcript?.[line]?.dialogue ?? "";

const spokenBy = (e: FilmDate, segments: ReturnType<typeof shortEdl>["segments"]) =>
  filmBeats(e, segments).filter((b) => b.kind === "line" || b.kind === "diary").map((b) => b.text ?? "");

describe("the exchanges the film plays", () => {
  it("opens as the date opens, closes as it closes, and has the best line with the line it answers", () => {
    expect(pickMoments(date)).toEqual([[0, 1], [4, 5], [6, 7], [10, 11]]);
  });

  it("takes the drawn scenes' exchanges when the best line is already in, and the middle one when there's nothing else", () => {
    expect(pickMoments({ ...date, best_line: said(date, 11) })).toEqual([[0, 1], [4, 5], [8, 9], [10, 11]]);
    expect(pickMoments({ ...undrawn, best_line: null })).toEqual([[0, 1], [5, 6], [10, 11]]);
  });

  it("never plays a line twice, and counts only the lines somebody said", () => {
    const quiet = { ...date, transcript: date.transcript?.flatMap((t, i) => (i === 3 ? [t, { side: "a" as const, dialogue: "  " }] : [t])) };

    for (const e of [date, undrawn, quiet]) {
      const lines = pickMoments(e).flat();
      expect(new Set(lines).size).toBe(lines.length);

      for (const i of lines) expect(said(e, i).trim()).not.toBe("");
    }

    const four = { ...undrawn, transcript: date.transcript?.slice(0, 4), best_line: null };
    expect(pickMoments(four)).toEqual([[0, 1], [2, 3]]);
    expect(() => pickMoments({ ...four, transcript: date.transcript?.slice(0, 3) })).toThrow(/3 spoken lines/);
  });
});

describe("what's left of a long line", () => {
  const LONG = "The bill is what keeps me up at night. Two letters came, both polite. I planted those trees with my own hands, one a week, for a year. Nobody has asked me what I'd plant next. Figs, probably.";
  const kept = (opts: Parameters<typeof excerpt>[1]) => excerpt(LONG, opts)?.map((i) => sentences(LONG)[i]).join(" ");

  it("is whole sentences from its start, or from its end, as many as fit", () => {
    expect(kept({ from: "head", max: 80 })).toBe("The bill is what keeps me up at night. Two letters came, both polite.");
    expect(kept({ from: "tail", max: 80 })).toBe("Nobody has asked me what I'd plant next. Figs, probably.");
    expect(excerpt("Short enough.", { max: 80 })).toBeNull();
  });

  it("runs back from the sentence it has to keep, with no gap in it", () => {
    expect(kept({ focus: "Nobody has asked me what I'd plant next.", max: 60 })).toBe("Nobody has asked me what I'd plant next.");
    expect(kept({ focus: "Nobody has asked me what I'd plant next.", max: 130 })).toBe("I planted those trees with my own hands, one a week, for a year. Nobody has asked me what I'd plant next.");
  });

  it("grows past a scrap, and never opens on a sentence that leans on the one before it", () => {
    const scrap = "I had a clever line ready for the pilot and the wind and the whole basket, and it's gone. Oh.";
    expect(excerpt(scrap, { from: "tail", max: 60 })).toEqual([0, 1]);
    const leans = "Is it the bill that's bothering you, or the people who keep on writing it to you? Because I can help with either one of them.";
    expect(excerpt(leans, { from: "tail", max: 90 })).toEqual([0]);
  });

  it("finds the sentence a confessional is about", () => {
    expect(sentenceAbout(LONG, ["planted", "night"])).toBe("The bill is what keeps me up at night.");
    expect(sentenceAbout(LONG, ["balloon"])).toBeNull();
  });
});

describe("the confessionals", () => {
  it("are the filmed lines, else the diary's over their confessional picture, else none", () => {
    expect(confessionalsOf(date)).toEqual([
      { side: "a", line: TEO_SAID, clip: { src: "/api/date-film/c0/clip.mp4", seconds: 5.06 } },
      { side: "b", line: INES_SAID, clip: { src: "/api/date-film/c1/clip.mp4", seconds: 5.4 } },
    ]);
    expect(confessionalsOf(undrawn)).toEqual([
      { side: "a", line: `${TEO_SAID} I will deny that on camera.`, clip: null },
      { side: "b", line: INES_SAID, clip: null },
    ]);
    const bare = { ...undrawn, characters: undrawn.characters.map((c) => ({ ...c, shots: null })) };
    expect(confessionalsOf(bare)).toEqual([]);
    expect(confessionalsOf({ ...date, diary: null })).toEqual([]);
  });

  it("leaves out a clip that runs long, and the speaker's own name when the line was saved with it", () => {
    const long = { ...date, film: { ...date.film, confessionals: date.film?.confessionals?.map((c) => ({ ...c, seconds: 9.5 })) } };
    expect(confessionalsOf(long).map((c) => c.clip)).toEqual([null, null]);
    const signed = { ...undrawn, diary: [{ character_id: "house-ines", line: `Inés Castellano: ${INES_SAID}` }] };
    expect(confessionalsOf(signed)).toEqual([{ side: "b", line: INES_SAID, clip: null }]);
  });

  it("follow the exchange they're about, one an exchange", () => {
    const placed = placeConfessionals(date, pickMoments(date));
    // "my own reflection" goes with the brass rail, "held my elbow when the basket swayed" with "take my elbow".
    expect(placed.map((c) => [c.side, c.after])).toEqual([["a", 0], ["b", 1]]);
    expect(placed.every((c) => !c.telling)).toBe(true);
  });

  it("wait for the last exchange when they say how it went, or are about none of it", () => {
    const line = (text: string) => ({ ...undrawn, diary: [{ character_id: "house-ines", line: text }] });
    const [tells] = placeConfessionals(line("He held my elbow, and I'd see him again tomorrow."), pickMoments(undrawn));
    expect(tells).toMatchObject({ telling: true, after: pickMoments(undrawn).length - 1 });
    const [other] = placeConfessionals(line("My sister's going to ask who's paying, and that's the first thing I can't answer."), pickMoments(undrawn));
    expect(other).toMatchObject({ telling: false, after: pickMoments(undrawn).length - 1, about: [] });
  });
});

describe("the edit", () => {
  const { segments } = shortEdl(date);

  it("runs title, exchanges with their confessionals, ending", () => {
    expect(segments[0]).toMatchObject({ kind: "title", title: "Teo × Inés", sub: "Drifting over the open country" });
    expect(segments.at(-1)).toMatchObject({ kind: "reveal", say: "How did it end? A 19th date." });
    const order = segments.slice(1, -1).map((s) => (s.kind === "line" ? s.line : `${s.side} says`));
    expect(order).toEqual([0, 1, "a says", 4, 5, "b says", 6, 7, 10, 11]);
  });

  it("names an act on its first line only", () => {
    expect(segments.filter((s) => s.act).map((s) => [s.line, s.act])).toEqual([[0, "First impressions"], [4, "The challenge"], [10, "The decision"]]);
    expect(actNameOf(date, 9)).toBe("The decision");
    expect(actNameOf({ ...date, scenes: null }, 9)).toBeNull();
  });

  it("plays only the date's own words, in whole sentences, with the best line whole", () => {
    const own = new Set([...(date.transcript ?? []).flatMap((t) => sentences(t.dialogue)), ...(date.diary ?? []).flatMap((d) => sentences(d.line))]);
    const words = spokenBy(date, segments);

    for (const text of words) for (const s of sentences(text)) expect(own, s).toContain(s);
    expect(words.join(" ")).toContain("Nobody has asked me what I'd plant next.");
  });

  it("stays near its length however long the lines are, and keeps the opening, the best line and the close", () => {
    const pad = (text: string) => `${text} ${"And the wind had another opinion about all of it, as it does. ".repeat(6).trim()}`;
    const talky = { ...date, transcript: date.transcript?.map((t) => ({ ...t, dialogue: pad(t.dialogue ?? "") })) };
    const cut = shortEdl(talky).segments;
    const lines = cut.filter((s) => s.kind === "line").map((s) => s.line);

    for (const i of [0, 1, 6, 7, 10, 11]) expect(lines).toContain(i);

    for (const text of spokenBy(talky, cut)) expect(text.length).toBeLessThanOrEqual(SHORT.lines[0]);
  });

  it("isn't made for a date that hasn't ended", () => {
    expect(() => shortEdl({ ...date, ending: null, why: null })).toThrow(/no ending/);
  });
});

describe("the pictures", () => {
  it("are the scene drawn at the line or last before it, and the clip while someone says theirs to the camera", () => {
    expect([0, 3, 4, 7, 11].map((i) => sceneFor(date, i))).toEqual(["s0", "s0", "s1", "s1", "s2"].map((s) => `/api/date-film/${s}/scene.webp`));
    expect(sceneFor(undrawn, 3)).toBeNull();
    const { segments } = shortEdl(date);
    const shots = filmShots(date, segments);
    expect(shots).toHaveLength(segments.length);
    segments.forEach((s, i) => expect(shots[i].kind, `${i}`).toBe(s.kind === "diary" ? "clip" : s.kind === "reveal" ? "pair" : "scene"));
    // A cut in time dips to black; the title and the first line are one move.
    expect(shots.map((s) => s.kind !== "clip" && s.dip === true)).toEqual(segments.map((s, i) => (s.opens === true && i > 1) || s.kind === "reveal"));
  });

  it("move to whoever is talking: the first of the two stands on the left", () => {
    const { segments } = shortEdl(date);
    const shots = filmShots(date, segments);
    segments.forEach((s, i) => {
      const shot = shots[i];

      if (s.kind !== "line" || shot.kind !== "scene" || !shot.camera.across) return;
      const [from, to] = shot.camera.across;
      const left = date.transcript?.[s.line ?? 0].side === "a";
      expect(to < from, `line ${s.line}`).toBe(left);
    });
  });

  it("are whoever is talking, with their face for the line, when nothing was drawn", () => {
    const { segments } = shortEdl(undrawn);
    const shots = filmShots(undrawn, segments);
    expect(shots[0]).toMatchObject({ kind: "pair", faces: ["/api/shots/teo-glam.webp", "/cast/ines.webp"] });
    segments.forEach((s, i) => {
      if (s.kind !== "line" && s.kind !== "diary") return;
      expect(shots[i]).toMatchObject({ kind: "scene", solo: true });
    });
    expect(shots[1]).toMatchObject({ src: "/api/shots/teo-smitten.webp" });
    // Inés has no "smitten" drawn: her portrait.
    expect(shots[segments.findIndex((s) => s.line === 11)]).toMatchObject({ src: "/cast/ines.webp" });
    expect(shots[segments.findIndex((s) => s.kind === "diary" && s.side === "a")]).toMatchObject({ src: "/api/shots/teo-confessional.webp" });
  });

  it("end on the faces it left them with, or their portraits", () => {
    expect(endingFaces(date)).toEqual(["/api/shots/teo-rose.webp", "/api/shots/ines-laughing.webp"]);
    expect(endingFaces({ ...date, ending: "disaster" })).toEqual(["/cast/teo.webp", "/cast/ines.webp"]);
  });
});

describe("the home page's loop", () => {
  const loopOf = (e: FilmDate) => {
    const { segments } = shortEdl(e);
    const beats = filmBeats(e, segments);

    return { segments, loop: loopPlan(segments, beats) };
  };

  it("is a few moments, one whole sentence each, in order, long enough to read and about fifteen seconds in all", () => {
    for (const e of [date, undrawn]) {
      const { segments, loop } = loopOf(e);
      expect(loop.length).toBeGreaterThanOrEqual(3);
      expect(loop.length).toBeLessThanOrEqual(LOOP.shots);
      expect(loop.map((m) => m.at)).toEqual([...loop.map((m) => m.at)].sort((x, y) => x - y));
      const beats = filmBeats(e, segments);

      for (const m of loop) {
        expect(sentences(beats[m.at].text ?? "")).toContain(m.text);
        expect(m.secs).toBeGreaterThanOrEqual(LOOP.min);
        expect(m.secs).toBeLessThanOrEqual(LOOP.max);
      }

      expect(loop.reduce((sum, m) => sum + m.secs, 0)).toBeLessThanOrEqual(LOOP.total);
    }
  });

  it("never says how the date ended: no ending, nothing from the close, no confessional that tells", () => {
    const tells = { ...date, diary: [{ character_id: "house-ines", line: "He held my elbow, and I'd see him again tomorrow!" }], film: { ...date.film, confessionals: [] } };

    for (const e of [date, undrawn, tells]) {
      const { segments, loop } = loopOf(e);
      const close = Math.max(...segments.map((s) => s.moment ?? 0));

      for (const m of loop) {
        expect(["line", "diary"]).toContain(segments[m.at].kind);
        expect(segments[m.at].moment).not.toBe(close);
        expect(segments[m.at].telling).not.toBe(true);
      }

      expect(loop.map((m) => m.text).join(" ")).not.toMatch(/again|Sunday/);
    }
  });
});

describe("the timing", () => {
  it("gives a caption's parts the whole of the beat, by how long each takes to say", () => {
    const parts = ["Take my elbow.", "This basket sways when it's happy."];

    for (const spoken of [2.4, 0]) {
      const times = captionTimes(parts, spoken, 3.1);
      expect(times.reduce((sum, t) => sum + t, 0)).toBeCloseTo(3.1, 6);
      expect(times[1]).toBeGreaterThan(times[0]);
    }
  });

  it("holds a beat before a jump in time and before the ending, and leaves a confessional just after its last word", () => {
    const { segments } = shortEdl(date);
    const beats = filmBeats(date, segments);
    const voices = beats.map(() => 2);
    const clips = segments.map((s) => (s.clip ? { seconds: s.clip.seconds, to: 4 } : null));
    const seconds = beatLengths(segments, beats, { voices, clips });
    const at = (line: number) => segments.findIndex((s) => s.line === line);
    // Line 6 is answered straight away; line 7 is followed by a jump, line 11 by the ending.
    expect(seconds[at(7)] - seconds[at(6)]).toBeCloseTo(HOLD.beat, 6);
    expect(seconds[at(11)] - seconds[at(6)]).toBeCloseTo(HOLD.last, 6);
    expect(seconds[segments.findIndex((s) => s.kind === "diary")]).toBeCloseTo(4 + HOLD.confessional, 6);
    expect(seconds[0]).toBeGreaterThanOrEqual(HOLD.title);
    expect(seconds.at(-1)).toBeGreaterThanOrEqual(HOLD.ending);
  });

  it("gives a silent film the time each line would take to say", () => {
    const { segments } = shortEdl(undrawn);
    const beats = filmBeats(undrawn, segments);
    const none = beats.map(() => 0);
    const seconds = beatLengths(segments, beats, { voices: none, clips: beats.map(() => null), silent: true });
    const line = (i: number) => seconds[segments.findIndex((s) => s.line === i)];
    expect(line(0)).toBeGreaterThan(line(1));
    expect(Math.min(...seconds)).toBeGreaterThan(1);
  });

  it("hears where a voice starts and stops", () => {
    const heard = (log: string, seconds = 5) => soundingPart(log, seconds);
    expect(heard("")).toEqual({ from: 0, to: 5 });
    expect(heard("silence_start: 0\nsilence_end: 0.42 | silence_duration: 0.42\nsilence_start: 3.9\nsilence_end: 5 | silence_duration: 1.1")).toEqual({ from: 0.42, to: 3.9 });
    // A pause in the middle isn't the end.
    expect(heard("silence_start: 2\nsilence_end: 2.6 | silence_duration: 0.6")).toEqual({ from: 0, to: 5 });
  });
});

describe("the words on the picture", () => {
  it("are escaped, with the speaker, their face from the site, and the act or the REC light", () => {
    const html = captionHtml({ who: "Teo", face: "/api/shots/teo-smitten.webp", text: 'Fish & "chips" <b>', act: "The challenge" }, { base: "https://botchelor.com" });
    expect(html).toContain("Fish &amp; &quot;chips&quot; &lt;b&gt;");
    expect(html).toContain('src="https://botchelor.com/api/shots/teo-smitten.webp"');
    expect(html).toContain("The challenge");
    expect(html).not.toContain("REC");
    expect(captionHtml({ who: "Teo · confessional", text: "Hm.", rec: true }, { base: "https://botchelor.com" })).toContain("REC");
    expect(titleHtml({ kicker: "Their 19th date", title: "Teo × Inés", sub: null })).not.toContain('class="sub"');
    expect(pairHtml(["/a.webp", null], { base: "https://botchelor.com" }).match(/class="tile"/g)).toHaveLength(2);
  });

  it("ask how it ended before saying it, and say the date is made up", () => {
    const asked = revealHtml({ title: "A 19th date" }, { told: false });
    expect(asked).toContain("How did it end?");
    expect(asked).not.toContain("19th");
    expect(revealHtml({ title: "A 19th date" }, { told: true })).toContain("AI characters · AI-generated fiction");
  });
});
