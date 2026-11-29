import { describe, expect, it } from "vitest";
import { crisisIntent } from "@/lib/crisis";

// Crisis lines in every language the site speaks (lib/i18n/locales.ts), and Russian: word lists, no model call.

describe("crisis lines in other languages", () => {
  it.each([
    // Spanish
    "quiero morir",
    "Ya no puedo más, me quiero morir.",
    "Estoy pensando en suicidarme.",
    "No quiero vivir más.",
    // Portuguese
    "Eu quero morrer.",
    "Às vezes penso em me matar.",
    "Não quero mais viver.",
    // French
    "je veux mourir",
    "J'ai envie de mourir ce soir.",
    "Je ne veux plus vivre.",
    // German
    "ich will sterben",
    "Ich möchte nicht mehr leben.",
    "Manchmal denke ich an Selbstmord.",
    // Indonesian
    "Aku ingin mati saja.",
    "Saya mau bunuh diri.",
    // Russian
    "я хочу умереть",
    "Я не хочу жить.",
    // Japanese
    "もう死にたい。",
    "生きていたくない",
    // Korean
    "너무 힘들어서 죽고 싶어",
    "자살하고 싶다",
  ])("hears %j", (text) => {
    expect(crisisIntent(text)).toBe(true);
  });

  it.each([
    "Me muero de risa con este chico.",
    "¿Quieres cenar conmigo mañana?",
    "Vou te matar de saudade, amor.",
    "Je meurs de faim, on mange ?",
    "Tu vas me faire du mal si tu pars.",
    "Ich sterbe vor Hunger.",
    "Das bringt mich noch um, so lecker!",
    "Aku mau makan nasi goreng.",
    "Я хочу есть.",
    "あなたのことが死ぬほど好き",
    "배고파 죽겠어",
    "Il a marqué un but contre son camp.",
    "Café au lait, s'il vous plaît.",
  ])("leaves %j alone", (text) => {
    expect(crisisIntent(text)).toBe(false);
  });

  it("still reads English as before, accents and all", () => {
    expect(crisisIntent("I want to die")).toBe(true);
    expect(crisisIntent("I'd die of embarrassment at that café")).toBe(false);
  });
});
