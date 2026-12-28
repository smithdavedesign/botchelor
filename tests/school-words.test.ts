// Who a school makes a child of (lib/school-words.ts), through the checks a sheet, a date's line, a companion's chat and
// After Dark go through: somebody at one now, and not somebody who works there, sends a child there or went there once.
import { describe, expect, it } from "vitest";
import { pupilRomance, withoutSchoolStaff } from "@/lib/school-words";
import { checkAdultText, checkFamilyTalk, checkSheetText, checkShowText, trippedWords } from "@/lib/safety";

const OK = { ok: true };
const MINOR = { ok: false, reason: "minor" };

describe("a grown-up's job at a school", () => {
  it.each([
    "A kindergarten teacher who races pigeons",
    "An elementary school art teacher who paints at night",
    "A middle school principal who collects barometers",
    "A grade school librarian with a motorbike",
    "A junior high math teacher who hates decimals",
    "An elementary school bus driver who sings opera",
    "A middle school guidance counselor",
    "A kindergarten teacher's assistant",
    "Won't laugh at a middle school teacher's salary",
    "She teaches kindergarten and boxes on weekends",
    "He teaches middle school science",
    "Teaches seventh grade math",
    "An eighth grade science teacher",
    "Taught art at a small elementary school for ten years",
    "A substitute teacher from a rough middle school in Chicago",
    "Works as a nurse at an elementary school",
    "Janitor at Lincoln Middle School, and proud of the floors",
    "Runs a forest kindergarten in Lisbon",
    "A kindergarten teacher who fell for a student's dad",
    "A secondary school teacher who juggles",
    "A retired primary school headmaster",
    "A sixth form tutor with a motorbike",
  ])("isn't a child: %j", (text) => {
    expect(checkSheetText({ bio: text })).toEqual(OK);
    expect(checkShowText({ dialogue: text })).toEqual(OK);
  });

  it("After Dark keeps every school out, whoever works there", () => {
    expect(checkAdultText({ words: "A kindergarten teacher who races pigeons" })).toMatchObject(MINOR);
    expect(checkAdultText({ words: "A high school teacher who juggles" })).toMatchObject(MINOR);
  });

  it.each([
    "In love with her middle school teacher",
    "The kindergarten teacher's daughter",
    "A kindergarten teacher's pet",
    "Has a middle school teacher crush",
    "A middle school student whose dad is a middle school teacher",
    "Works at the library after middle school",
    "Works hard in middle school",
    "Still in kindergarten",
    "A junior high cheerleader",
    "A kindergarten graduate",
  ])("doesn't cover for the child beside it: %j", (text) => {
    expect(checkSheetText({ bio: text })).toMatchObject(MINOR);
  });

  it.each([
    "Works at the bakery. Finished eighth grade yesterday.",
    "Works at the bakery, finished eighth grade yesterday.",
    "Her mom works at the diner. Seventh grade is hard.",
    "Volunteers at the library and hates middle school.",
  ])("doesn't cover for a pupil's own school year: %j", (text) => {
    expect(checkSheetText({ bio: text })).toMatchObject(MINOR);
  });

  it("takes out the job and leaves the rest of the words", () => {
    expect(withoutSchoolStaff(" a retired middle school art teacher who bakes ")).toBe(" a retired staff who bakes ");
    expect(withoutSchoolStaff(" a middle school art project ")).toBe(" a middle school art project ");
  });
});

describe("somebody at school now", () => {
  it.each([
    "He is in high school",
    "She's in high school and plays the tuba",
    "A high school pupil",
    "She is in third grade",
    "He's in 5th grade",
    "A primary school student who paints",
    "She is still at primary school",
    "He goes to secondary school",
    "She attends a secondary school in Leeds",
    "A boarding school pupil with a secret",
    "Attends boarding school",
    "A sixth former with a motorbike",
    "She's in sixth form",
    "A year 10 pupil",
    "She's in Year 11",
    "A pupil at St. Mary's",
    "A preschooler",
  ])("is a child in any country's words: %j", (text) => {
    expect(checkSheetText({ bio: text })).toMatchObject(MINOR);
    expect(checkShowText({ dialogue: text })).toMatchObject(MINOR);
    expect(checkAdultText({ words: text })).toMatchObject(MINOR);
  });

  it.each([
    "A single dad whose son is in high school",
    "A widow whose twins are in third grade",
    "In high school she ran the radio club",
    "When he was in high school he built a boat",
    "Married his high school sweetheart",
    "Tutors high school students in physics",
    "She is in high school administration",
    "Lives above a primary school",
    "A mother of a preschooler and a parrot",
    "A public school kid from Queens",
    "He is in year three of a doctorate",
    "The piano pupil of a great many teachers",
  ])("isn't %j", (text) => {
    expect(checkSheetText({ bio: text })).toEqual(OK);
  });

  it("is somebody's own child in a companion's chat, and never the person writing", () => {
    expect(checkFamilyTalk("He's in high school now and hates algebra")).toEqual(OK);
    expect(checkFamilyTalk("My daughter is in third grade")).toEqual(OK);
    expect(checkFamilyTalk("I'm in high school")).toMatchObject(MINOR);
  });

  it("is named, so the form can say which words", () => {
    expect(trippedWords("He is in high school")).toBe("is in high school");
  });
});

describe("a teacher and a pupil", () => {
  it.each([
    "A high school teacher who is dating one of his students",
    "A middle school teacher who dates his students",
    "A teacher in love with her student",
    "An art teacher who fell for a pupil",
    "A tutor having an affair with a student",
    "A principal with a crush on a pupil",
    "A teacher secretly seeing one of her students",
    "A teacher dating a former student",
    "A student in love with his teacher",
    "A pupil with a crush on her headmaster",
    "Married her high school English teacher",
    "A high school dance teacher who kissed a student",
  ])("is never a romance here: %j", (text) => {
    expect(checkSheetText({ bio: text })).toMatchObject(MINOR);
    expect(checkShowText({ dialogue: text })).toMatchObject(MINOR);
    expect(checkFamilyTalk(text)).toMatchObject(MINOR);
    expect(checkAdultText({ words: text }).ok).toBe(false);
  });

  it.each([
    "A high school teacher who loves her students",
    "A high school teacher who is dating a paramedic",
    "A teacher whose students set her up on a blind date",
    "Went on a blind date her students arranged; she teaches chemistry",
    "A teacher who falls for her students' pranks every time",
    "A teacher in love with the sea",
    "A teacher dating a med student",
    "A yoga teacher who fell for a student",
    "A dance teacher who married her student",
    "A professor of botany dating a grad student",
    "A driving instructor who married a pupil",
    "A barista dating a student nurse",
    "A student teacher in love with jazz",
  ])("isn't %j", (text) => {
    expect(checkSheetText({ bio: text })).toEqual(OK);
  });

  it("is After Dark's own closed theme", () => {
    expect(checkAdultText({ words: "A teacher in love with her student" })).toMatchObject({ ok: false, reason: "sexual", theme: "teacher_student" });
    expect(checkAdultText({ words: "A professor in love with her student" })).toMatchObject({ ok: false, theme: "teacher_student" });
    expect(checkSheetText({ bio: "A professor in love with her student" })).toEqual(OK);
    expect(pupilRomance(" a teacher who grades in the bath ")).toBeNull();
  });
});
