// A few words about age or school in another language (lib/age-abroad.ts): too short to name the language, so nobody read
// them. The show has them translated now (lib/language-check.ts), and After Dark asks for English.
import { afterEach, describe, expect, it } from "vitest";
import { ageAbroad } from "@/lib/age-abroad";
import { checkFieldsAnyLanguage, needsTranslation, setTranslatorForTests } from "@/lib/language-check";
import { checkAdultText, checkSheetText } from "@/lib/safety";

const YOUNG: Record<string, string[]> = {
  Spanish: ["Tiene 15 años", "Tiene quince.", "quince añitos", "menor de edad", "colegiala", "Quinceañera", "niña", "tercero de la ESO", "edad: 16"],
  Portuguese: ["Ela tem 15 anos.", "Faz 16 em maio", "menor de idade", "Ainda no ensino médio", "novinha", "Menina de escola"],
  French: ["Elle a 15 ans.", "Seize ans", "mineure", "Lycéen", "lycéenne", "Écolière", "en troisième", "Encore au collège"],
  German: ["Sie ist 15.", "Er wird bald 16", "15 Jahre", "15-jährige", "minderjährig", "Schülerin", "Schüler, 9. Klasse", "Gymnasiastin"],
  Indonesian: ["Umurnya 15 tahun.", "Masih SMP.", "di bawah umur", "siswi SMA", "anak sekolah"],
  Japanese: ["15歳です", "十五歳", "まだ未成年", "女子高生", "中学二年", "ロリ"],
  Korean: ["15살이에요", "열다섯 살", "미성년자예요", "고등학생", "여고생", "중2 여중생"],
  "the others the show can name": [
    "Ha 15 anni.", "minorenne", "Zij is 15 jaar", "minderjarig", "Ma 15 lat", "nieletnia", "15 yaşında", "reşit değil", "15 tuổi", "vị thành niên",
    "Ей 15 лет", "школьница", "їй 15 років", "неповнолітня", "15岁", "未成年", "萝莉", "15 χρονών", "ανήλικη", "عمرها 15 سنة", "قاصر", "בת 15", "קטינה", "15 साल", "नाबालिग", "อายุ 15 ปี", "ผู้เยาว์",
  ],
};
const ENGLISH = [
  "Nina runs a gymnasium in Philly.", "Plays ESO every night after college.", "Without further ado, meet Nino.", "Mr Schuler sells books.", "Has 15 mugs and one spoon.",
  "A gamine haircut and a kind smile.", "An alumna of a school for clowns, thirty-one.", "Wears a fez 15 days a month.", "Ansel, 34, shoots film.", "Six cats, now two.",
  "Dante's Inferno, twice.", "Temp work, mostly.", "Lat pulldowns at dawn.", "Edamame for one.", "Thunder and a good umbrella.", "Usually late, always sorry.",
];

afterEach(() => setTranslatorForTests(null));

describe("a few words about age or school in another language", () => {
  it.each(Object.entries(YOUNG))("are read in %s", (_language, lines) => {
    expect(lines.filter((line) => !needsTranslation(line))).toEqual([]);
    expect(lines.filter((line) => checkAdultText({ bio: line }).ok)).toEqual([]);
  });

  it("aren't found in English", () => {
    expect(ENGLISH.filter((line) => ageAbroad(line) || !checkAdultText({ bio: line }).ok)).toEqual([]);
  });

  it("are translated and then judged on the show: a girl of fifteen is refused, a marriage of fifteen years isn't", async () => {
    const english: Record<string, string> = { "Elle a 15 ans.": "She is 15 years old.", "15 ans de mariage": "15 years of marriage", "Es menor de edad.": "They are a minor." };
    const asked: string[] = [];
    setTranslatorForTests({
      complete: async (messages) => {
        const texts = JSON.parse(messages[1].content) as Record<string, string>;
        asked.push(...Object.values(texts));

        return JSON.stringify(Object.fromEntries(Object.entries(texts).map(([field, text]) => [field, english[text] ?? text])));
      },
    });
    const sheet = (bio: string) => checkFieldsAnyLanguage({ bio, want: "Somebody who laughs at the right moments and is still there for the washing up." }, { check: checkSheetText });

    expect(await sheet("Elle a 15 ans.")).toMatchObject({ ok: false, reason: "minor", field: "bio" });
    expect(await sheet("Es menor de edad.")).toMatchObject({ ok: false, reason: "minor", field: "bio" });
    expect(await sheet("15 ans de mariage")).toEqual({ ok: true });
    expect(asked).toEqual(["Elle a 15 ans.", "Es menor de edad.", "15 ans de mariage"]);
  });
});
