/**
 * The language a chat is in: a character texts people in theirs (docs/companions.md, "In your language").
 *
 * What they text says it first: the newest of their messages that shows a language. Texts are short and slangy ("holaa
 * cómo estás?", "lagi ngapain?"), too short for lib/language.ts, which reads a paragraph, so this one knows how people
 * text in the site's languages and their neighbours. A message that shows none ("ok", "jajaja") changes nothing, and
 * before they've written anything it's the language they read the site in.
 *
 * English is the prompt as it always was: nothing here adds a word to it.
 */
import { isLocale } from "./i18n/locales";
import { detectLanguage, LANGUAGE_NAMES, scriptLanguage, type LanguageCode } from "./language";
import { normalized } from "./text";

/**
 * How each language is texted, in small letters without accents: everyday words and the short forms people type. A word
 * two of them share is listed in both and counts for half; one that three or more share says nothing and is left out.
 */
const TEXTED = {
  en: `the you your u ur ure youre what whats how hows my i'm im it's its that thats this with have having had were
    are arent aren't and but not just like love loved want wanted need know think thinking thought really good great
    nice night goodnight day today tonight tomorrow yesterday morning evening week work working home sleep asleep
    awake tired thanks thank thx ty please pls yeah yes yep yup nah nope sup well where when why who which
    for from about there here her his she they them their us our been being going gonna wanna gotta kinda lemme gimme
    would could should will won't wont i'll i'd i've ive you're you've he's hes she's shes let's lets tell told talk
    talking make made making get got getting come coming see seen saw watch watched watching feel feeling feels felt
    bad best better much more some something someone any anything one two first last never always maybe too very
    still did didn't didnt does doesn't doesnt don't dont can can't cant if all out up down off right wrong same sure
    true wait stop back over again after before because cuz bc cause also then than now rn idk omg tbh ngl btw brb
    ikr lmao wow ugh aww yay dude bro girl guy guys friend friends boyfriend girlfriend dating dinner lunch breakfast
    food eat eating hungry coffee dog cat rain cold hot long short little lot lots thing things time life people
    person say said says mean means meant miss missed hope happy sad alone lonely crying funny cute pretty weird
    crazy awkward story book movie show episode season play playing try trying find found give take keep help every
    everyone nothing nobody enough way world old new big real heart hug hugs later soon school job boss mom dad
    sister brother house money car phone actually honestly literally totally seriously bored broke busy sick needs
    need's learned focus brain bruh yikes word cheers mate appreciate idea trick finally growing chill man has
    opinions though definitely basically probably apparently okay yo kk ta sus nada male chat even total ate ask
    comment content moment studio chef plus arrive chose pour sore net bin per son hay tan sale sip voila encore speak
    speaking spoke english spanish french german italian portuguese japanese korean language languages translate
    translation understand understood`,
  es: `hola holaa holaaa holi holis buenas buenos dias noche noches tarde tardes estas esta estoy estaba estamos
    estan esto este ese esa eso esos esas eres soy somos son es los las unos unas del al con por para pero porque xq
    pq muy mucho mucha muchos muchas gracias graciass porfa porfavor favor yo ella ellos ellas mis tus su sus usted
    ustedes vosotros nosotros nos vos oye oyes tio tia wey guey che jaja jajaja jajajaja jajaj jeje bien mejor peor
    hoy ayer manana ahora ahorita luego despues antes siempre nunca tambien tb tmb tampoco nada todo todos algo
    alguien alguna algun cuando donde quien cual cuanto cuantos hace haces hacer hago hacen haciendo tengo tienes
    tiene tenes tenemos quiero quieres queres quiere quisiera puedo puedes podes puede voy vas vamos fue fui era eras
    hay habia visto viste vi gusta gusto gustas gustan gustaria encanta encanto amo creo crees quizas cuentame
    contame cuenta contar dime decime dimelo digo dice dijo hablame hablar habla cansada cansado cansadisima aburrida
    aburrido trabajo trabajar trabajando curro curso clase examen jefe sueno comida comer cenar cena hambre perro
    gato lluvia frio calor novio novia pareja cita citas chico chica chicos amigo amiga verdad vale bueno buena guapo
    guapa lindo linda claro pues entonces asi ahi alli alla aca aqui sin solo sola mas menos feliz siento perdon
    perdona disculpa finde semana lunes martes miercoles jueves viernes sabado domingo casa playa q como tal qtal ya
    nadie tan poco otro otra vez cosa cosas vida gente anda andas dale genial majo maja rompi dejo dormir despierta
    despierto besos beso abrazo cuidate chau adios venga vaya igual estuvo pasa paso pasando ando extrano extranas
    llevabamos tres anos salgo sales sale anoche mes van tener estar ser decir sigue sigues alegro alegra necesito
    mierda joder ostras jo dormi dormiste dormido manches chido padre lindisimo parece parecio pareces aburria llevas
    llevo vienes vengo viene suena suenas espanol amor entiendo habria quieras hubiera alguno ningun ninguna demasiado cafe mia
    mio tuyo echo hable hablemos dejame deja dejar olvido olvide`,
  pt: `oi oii oiii oie ola opa eai eae tudo bem vc vcs voce voces ce ta tao tava tavam estou estava nao n sim
    obrigado obrigada obg brigada brigado valeu vlw bom boa boas dia noite tarde meu minha meus minhas seu sua seus
    suas dele dela eu ele eles elas nos uma umas com em na nas da dos das portugues pra pro pras pelo pela mas muito muita
    muitos muitas mto mt hoje ontem amanha agora depois antes sempre nunca tambem tb tbm ainda aqui ali onde quando
    quem qual porque pq foi fui era sou somos sao tem tenho tinha tenha quero quer queria posso pode podia consigo
    consegui vou vai vamos bora fazer fazendo faz faco fez gosto gosta gostei gostou gostaria adorei adoro amei amo
    acho achei achou sei sabe sabia saudade saudades cansada cansado trabalho trabalhar trabalhando dormir dormiu
    acordei comer comida fome namorado namorada encontro gente kk kkk kkkk kkkkk kkkkkk rs rsrs nossa ne cara mano
    beleza blz entao sera assim isso essa esse nisso disso conta contar alguma algum coisa coisas qualquer semana fim
    prova escola chefe chuva frio calor cachorro gata terminei sozinha sozinho feliz triste amor linda lindo fofo
    fofa q como mais menos mal ate tchau beijo beijos abraco desculpa serio juro vida vontade preciso ajuda dms td hj
    oq oque doq mes ferias novidades marcar sexta sabado domingo segunda pedi sai atrasado ninguem melhor melhores
    momentos lembra vazio junto juntos sinto sente sentindo chorei chorar conversa conversar fala falar falou falei
    dizer disse parece pareceu quase tipo mesmo demais aprovado passei estranho`,
  fr: `salut slt coucou cc bonjour bjr bonsoir bonne bon bien nuit soir soiree matin journee merci mercii oui ouais
    ouaip ouii nan non ca cava c'est cest c'etait cetait est es suis sommes etes sont etait ete avoir j'ai jai t'as
    tas ont je j'en j'aime jaime j'adore jadore j'arrive jarrive j'etais t'es tu il elle elles nous vous moi toi lui
    leur ton mes tes ses des du au aux ce cet cette ces pas plus rien jamais toujours tjs encore aussi tres trop peu
    beaucoup mal mieux avec sans pour par dans sur chez quoi qui quand comment pourquoi pk pq ou fait fais faire faut
    vais va vas veux veut peux peut sais sait chais crois croire pense penses vu voir vois regarde regardes regarder
    raconte racontes truc trucs chose choses mec meuf copain copine rendez-vous rdv mdr mdrr ptdr dsl desole desolee
    stp svp bcp bisous bisou creve crevee fatigue fatiguee boulot bosse bosses bosser taf travail travaille dormir
    manger mange faim maison aujourd'hui aujourdhui ajd hier demain maintenant apres avant d'accord dac voila alors
    donc mais ouf rompu ami amie amis seul seule content contente drole gentil gentille mignon mignonne beau belle
    vie gens pluie froid chaud chien cafe dimanche samedi vendredi jeudi mercredi mardi lundi semaine vacances et
    envie parler besoin quelqu'un quelque ans annee meme juste grave tellement franchement enfin d'ailleurs qu'est
    qu'elle qu'il qu'on n'importe j'avoue j'hesite ravi ravie mercis y'a ya carrement parfait cours chaton rigolote
    rigolo francais anecdote toute tous toutes moment peur peine dormi reveille reveillee arrive arriver fini finir chatte`,
  de: `hallo halloo hallochen moin moinsen servus gruss tag tach guten gut gute guter gutes morgen abend nacht schlaf
    schlafen schlafe schlafst geschlafen ich du dich dir mich mir mein meine meinen meinem meiner dein deine deinen
    deinem deiner sein seine ihr ihm ihn sie er wir uns euch und oder aber auch nicht nich net kein keine keinen der
    das den dem des ein eine einen einem einer ist bist bin sind waren ware hab habe hast haben hatte hattest wird
    werde werden kann kannst konnen konnte muss musst soll sollte will willst wollte mag magst mochte mochtest gern
    gerne mit fur von vom zu zum zur auf aus bei nach uber unter vor wie wo wer wann warum wieso weshalb welche heute
    heut gestern ganz sehr schon wieder immer noch nur mal jetzt gleich spater erst dann denn doch ja nein nee jo
    klar genau echt wirklich danke dankeschon bitte tut leid mude arbeit arbeite arbeiten schule zuhause hause essen
    hunger freund freundin schluss zusammen getrennt drei jahre gesehen gemacht machst mache machen macht mach gehts
    geht gehst gehen geh weiss weisst glaub glaube denke denkst find finde findest gefallt liebe lieb lust irgendwas
    irgendwie egal erzahl erzahle sag alles nichts nix viel viele spass wochenende ne nen bisschen bissl nett suss
    lustig traurig allein einsam glucklich freu freue freut froh hund katze regen kalt kaffee chef tschuss tschau bis
    bald wetter bzw eigentlich endlich wahrscheinlich vielleicht hoffe hoff langweilig langweilt gelangweilt lenk
    schau schaue guck gucke serie deutsch halt na ach stimmt jup jep beiden erster neuen job lauft sich
    hoffentlich kommt komm kommst wohl bissle nachste woche wenig`,
  id: `aku kamu gue gua gw lu loe saya dia anda kita kami mereka yang yg dan atau tapi tp dengan dgn buat untuk dari
    ini itu tuh nih gak ga nggak ngga enggak engga tidak tdk bukan jangan belum belom blm udah sudah udh sdh dah lagi
    lg aja saja doang banget bgt bngt sangat sekali juga jg apa apaan gimana gmn bagaimana kenapa knp siapa kapan
    mana dimana berapa kalo kalau klo kok dong deh sih kan lah loh lho yaa iya iyaa iyah yap wkwk wkwkwk wkwkwkwk
    halo haloo hai pagi siang sore malam mlm selamat met tidur bobo bobok makan lapar laper capek cape capeek
    lelah kerja kerjaan kantor sekolah kuliah kampus tugas besok bsk kemarin kmrn hari minggu sabtu nanti ntar
    sekarang skrg terus trus suka sayang cinta kangen rindu sedih senang seneng bosan bosen sendiri sendirian temen
    teman pacar pacarku putus kencan nonton lihat liat cerita ceritain ceritakan bilang tau tahu gatau gatw mau
    pengen pengin ingin bisa harus makasih makasi makasii terima kasih maaf orang orangnya baik lucu cantik ganteng
    keren semangat emang emangnya kayak kaya kayaknya menurutku menurutmu enaknya enak abis habis jadi jd tahun
    bareng lama baru dulu hujan panas kucing anjing kopi istirahat sibuk ngapain sip oke balas bulan tumben
    makasihh infonya gaji naik`,
  it: `ciao ciaoo buongiorno buonasera buonanotte notte come stai sto sei sono sta stanno cosa cose perche xche dove
    chi grazie prego scusa scusami bene male benissimo anche ancora adesso oggi domani ieri sera stasera mattina
    giorno giornata tutto tutti niente nulla molto troppo piu mai questo questa quello quella mio mia miei tuo tua
    suo gli della dello degli dei nel nella con ho hai abbiamo hanno fatto detto dai davvero allora quindi pero
    ragazzo ragazza fidanzato fidanzata lavoro lavorare lavorato stanca stanco stanchissima sonno dormire mangiare
    fame bello bella brutto brutta voglio vorrei posso puoi vuoi vuole piace piaciuto raccontami dimmi insieme il di
    per ma io tu lui lei noi voi va vado vai fa fai fare c'e com'e po cane gatto pioggia freddo caldo amore sicuro
    serio forse sempre solo sola settimana capo mamma boh magari oddio certo presto esame studio studiare studiato
    andiamo vediamo vedere guardo guardare guardato davanti sorella fratello manca mancava avere essere siamo siete
    vicino qualcuno qualcosa nessuno dormo dormito domenica sabato lunedi venerdi dice dici dico alle alla allo al
    del dalla sulla tardi tranquillo tranquilla`,
  nl: `ik jij hij zij wij jullie niet geen wel ook maar nog met voor van op om naar bij uit hoe wat waar wie waarom
    wanneer ben bent zijn heb hebt heeft hebben had kan kun kunt moet wil wilt ga gaat gaan doe doet doen dag
    goedemorgen goedenavond goeienavond welterusten trusten slapen slaap slecht moe werk werken leuk leuke lekker
    mooi mooie echt eigenlijk even ff gewoon vandaag morgen gisteren vanavond avond dank dankje bedankt hoi hoii
    hallo doei jou jouw mijn zo dat dit deze als dan toen weer alweer altijd nooit veel beetje iets niks niets
    niemand iemand vertel vind vindt vond weet zeg denk denkt nee ja joh toch hoor mis honger eten zin regen koud
    koffie hond kat samen alleen verdrietig blij gelukkig jaar vriend vriendin fijne nacht prima jup oke baas school
    volgende week gast lang langer over na denken eindelijk ineens ze weg maandag`,
  pl: `czesc hej hejka siema elo co jak gdzie kiedy kto dlaczego czemu jest jestem jestes sa nie tak ale czy bo zeby
    ze juz jeszcze teraz dzis dzisiaj jutro wczoraj zawsze nigdy bardzo troche duzo malo dobrze dobry dobra dobranoc
    dzien noc wieczor dzieki dziekuje prosze przepraszam spoko okej moj moja moje twoj twoja mnie cie ciebie ona oni
    wy mam masz ma chce chcesz moge mozesz wiem wiesz mysle robisz robie lubie lubisz kocham spac praca pracy
    zmeczona zmeczony glodna glodny kawa pies kot sam sama smutno smutna zerwalam chlopak dziewczyna randka cos nic
    wszystko tez tylko nocy spokojnej dobrej udanego dnia pewnie skad koncu bylo znowu czekaj naprawde opowiedz udalo
    ktos kogos bylam bylem moze potrzebuje prostu czasu`,
  tr: `merhaba selam slm nasilsin naber iyi iyiyim kotu biz siz bir cok neden niye nasil nerede kim var yok misin
    musun degil evet hayir tamam tesekkur tesekkurler sagol lutfen gunaydin geceler aksamlar aksam gece bugun yarin
    dun simdi sonra yine hala hep hic sey seni beni bana sana benim senin sen canim askim ask sevgilim yorgunum uyku
    uyuyamiyorum yemek ac anlat istiyorum seviyorum biliyorum bilmiyorum gel kanka abi ama icin gibi daha guzel kedi
    kopek kahve anladim peki tamamdir kaldi biraz sanki galiba sabah hadi konusalim kiz artik yalniz bazen dedi
    izledim oldu olur olsun evde mu`,
} as const satisfies Partial<Record<LanguageCode, string>>;

/** The little words, most of them in several of these: each counts for LITTLE, in every language that has it. */
const LITTLE_WORDS = {
  es: "no que se me te mi si la lo de en un una y a o el le os",
  pt: "que se me te de do a o e os as um ja la so por eh si to",
  fr: "que se me te de la le les en un une si y a ma ta sa on",
  it: "no che se me te mi ti ci si la lo le de un una e a i o non in",
  de: "die in am im so es war man an was hat",
  nl: "de het een en is in je me te die er of was so",
  id: "si di ya in ke ada sama",
  en: "hey hi hello bye a i am me no in on so to is it was he be we man of or an as at do",
  pl: "to w z i a na do o u no sie mi",
  tr: "de da bu o ne mi az her",
} as const satisfies Partial<Record<LanguageCode, string>>;

const LITTLE = 0.4;

/** Each word, and what it counts for each language that texts it. */
const WEIGHTS: ReadonlyMap<string, readonly (readonly [LanguageCode, number])[]> = (() => {
  const users = new Map<string, Set<LanguageCode>>();

  // SAFETY: TEXTED and LITTLE_WORDS are checked where they're written: every key is a language's code.
  for (const [lang, words] of Object.entries(TEXTED) as [LanguageCode, string][])
    for (const w of words.split(/\s+/)) users.set(w, (users.get(w) ?? new Set()).add(lang));
  const weights = new Map([...users].map(([w, langs]) => [w, [...langs].map((l) => [l, 1 / langs.size] as const)]));

  // SAFETY: as above.
  for (const [lang, words] of Object.entries(LITTLE_WORDS) as [LanguageCode, string][])
    for (const w of words.split(" ")) weights.set(w, [...(weights.get(w) ?? []), [lang, LITTLE]]);

  return weights;
})();

/** Letters and signs only one of these languages writes, and its own name for itself ("speak english"): as good as a word. */
const TELLING: readonly (readonly [LanguageCode, RegExp])[] = [
  ["en", /\benglish\b/],
  ["es", /[ñ¿¡]/],
  ["pt", /[ãõ]/],
  ["de", /ß/],
  ["fr", /œ|\p{L}'(?:est|ai|as|es|a)(?!\p{L})|\bfran[cç]ais\b/u],
  ["pl", /[ąęłśźż]/],
  ["tr", /[ğşı]/],
];

/** Laughing in Korean ("ㅋㅋㅋ", "ㅠㅠ") says nothing of the language: people type it everywhere. */
const LAUGHING = /[ㄱ-ㅎㅏ-ㅣ]+/gu;

/** A text without accents, in small letters, as the words above are written. */
const plain = (text: string): string =>
  normalized(text.toLowerCase().replace(/[’‘]/g, "'"), "NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss").replace(/ı/g, "i").replace(/ł/g, "l");

/** A word drawn out ("heyyy", "goood", "holaaaa") is the word. Nobody means one longer than this. */
const LONGEST_WORD = 40;
const DRAWN_OUT = /(\p{L})\1{2,}/gu;

const weightsOf = (w: string) =>
  WEIGHTS.get(w) ?? (w.length > LONGEST_WORD ? [] : (WEIGHTS.get(w.replace(DRAWN_OUT, "$1$1")) ?? WEIGHTS.get(w.replace(DRAWN_OUT, "$1")) ?? []));

/** What people say who speak no other word of it: a whole message of this shows no language. */
const BORROWED = /^[^a-z]*(?:c'?est la vie|mamma mia|hasta la vista|bon appetit|bon voyage|deja vu|carpe diem|oui oui|por favor|adios amigos?|no problemo)[^a-z]*$/;

/** How much more the language they've been texting in counts than another, in a close call. */
const EXPECTED = 1.5;

export type Reading = { lang: LanguageCode; /** Two words of it or more, not one that anybody might borrow ("hola", "ciao"). */ sure: boolean };

/**
 * The language one text shows, or null when it shows none. `expected`: the one they've texted in so far, or read the site
 * in, which a close call goes to ("no me gusta" on a Spanish page is never Portuguese).
 */
export function textedIn(text: string, expected: LanguageCode | null = null): Reading | null {
  const said = text.replace(/https?:\/\/\S+|@\w+/g, " ").replace(LAUGHING, " ");
  const letters = scriptLanguage(said);

  // Two signs are a word. Characters alone may be Japanese or Chinese, so a few of them are only a guess.
  if (letters) return letters.n < 2 ? null : { lang: letters.lang, sure: letters.lang !== "zh" || letters.n >= 6 };

  const written = plain(said);

  if (BORROWED.test(written)) return null;

  const scores = new Map<LanguageCode, number>();
  const count = (lang: LanguageCode, n: number) => scores.set(lang, (scores.get(lang) ?? 0) + n);

  for (const w of written.split(/[^\p{L}']+/u)) for (const [lang, n] of weightsOf(w)) count(lang, n);

  for (const [lang, letter] of TELLING) if (letter.test(said.toLowerCase())) count(lang, 1);

  if (expected && scores.has(expected)) scores.set(expected, scores.get(expected)! * EXPECTED);

  const [top, second] = [...scores].sort((a, b) => b[1] - a[1]);
  const [n, next] = [top?.[1] ?? 0, second?.[1] ?? 0];

  if (top && n >= 0.8 && n > next * 1.25) return { lang: top[0], sure: n >= 1.5 && n >= next * 1.5 };
  // Longer than a text and none of those: lib/language.ts knows a few more.
  const read = detectLanguage(text);

  return read ? { lang: read, sure: true } : null;
}

/**
 * The language to talk with them in, from their messages, oldest first: the last that surely shows one, else the one they
 * read the site in (`reads`, null for English or not known), else what their hello lets on ("bonsoir :)"). Later on, one
 * word of another language in an English chat is a borrowed one ("hey" … "merci").
 */
export function chatLanguage(theirs: readonly string[], reads: LanguageCode | null): LanguageCode {
  let now = reads;
  let guess: LanguageCode | null = null;

  for (const [i, text] of theirs.entries()) {
    const read = textedIn(text, now);

    if (read?.sure) now = read.lang;
    else if (read && (i === 0 || read.lang === "en")) guess = read.lang;
  }

  return now ?? guess ?? "en";
}

/** The language each of a chat's messages is in, oldest first: one that shows none ("ok") is in the last one's. */
export function languagesIn(texts: readonly string[], reads: LanguageCode | null): LanguageCode[] {
  let now = reads ?? "en";

  return texts.map((text) => {
    const read = textedIn(text, now);

    if (read?.sure) now = read.lang;

    return now;
  });
}

/** How somebody you're getting to know is spoken to, where a language has more than one way. */
const SPOKEN_TO: Partial<Record<LanguageCode, string>> = {
  es: "tú, never usted",
  pt: "você, as in Brazil",
  fr: "tu, never vous",
  de: "du, never Sie",
  it: "tu, never Lei",
  nl: "je, never u",
  pl: "ty, never Pan or Pani",
  tr: "sen, never siz",
  ru: "ты, never Вы",
  uk: "ти, never Ви",
  id: "aku and kamu, never saya or Anda",
  ja: "casual, as friends text; です/ます only while they use it",
  ko: "해요체, or 반말 once they use it; never 당신",
  zh: "你, never 您",
};

/** What two people go on, where the first word that comes to mind is the one for a day on the calendar. */
const A_DATE: Partial<Record<LanguageCode, string>> = {
  es: "una cita, never una fecha",
  pt: "um encontro, never uma data",
  fr: "un rendez-vous or un date, never une date",
  it: "un appuntamento, never una data",
  pl: "randka, never data",
  tr: "buluşma, never tarih",
  id: "kencan, never tanggal",
};

/** The same for a line of the person's own, which mustn't say more about them than they have. */
const THEY_SPEAK: Partial<Record<LanguageCode, string>> = {
  ...SPOKEN_TO,
  ja: "casual, as friends text; no word for \"I\", as 俺, 僕 and あたし each say who they are",
  ko: "반말 or 해요체, whichever the person's own messages are in, to the end of every sentence; never 당신",
};

/** Where a word for a person says whether they're a man or a woman, which nobody has told the writer. */
const GENDERED: ReadonlySet<LanguageCode> = new Set(["es", "pt", "fr", "it", "pl", "ru", "uk", "ar", "he", "hi"]);

/** Languages whose word for "he" and "she" is the same. */
const NO_HE_OR_SHE: ReadonlySet<LanguageCode> = new Set(["id", "tr"]);

/**
 * The language to keep notes of a chat in (lib/companion-memory.ts, lib/companion-recaps.ts): the one they talk in, or,
 * when that's one they're practising (lib/companion-practice.ts), the one they read the site in.
 */
export const notesLanguage = (theirs: readonly string[], thread: { lang: string | null; practice?: unknown }): LanguageCode => {
  const reads = isLocale(thread.lang) ? thread.lang : null;

  return thread.practice ? (reads ?? "en") : chatLanguage(theirs, reads);
};

/** For those notes: `what` of the answer is in the chat's language, and how it speaks of the person. */
export const notesIn = (lang: LanguageCode, what: string): string =>
  `They talk in ${LANGUAGE_NAMES[lang]}: write ${what} in it, the way a native speaker would note it down. Every name stays spelled as it is here.${
    NO_HE_OR_SHE.has(lang)
      ? ""
      : ` Never guess whether the person is a man or a woman: only their own messages can say it, and until they do write it so that it doesn't show, never "he" or "she". A fact goes without a subject, as in "Is called Toni." and "Works nights."; a longer note uses their name.`
  }`;

/** For lines the person could send (lib/companion-ideas.ts), in the chat's language. */
export const theirLinesIn = (lang: LanguageCode): string =>
  [
    `They're talking in ${LANGUAGE_NAMES[lang]}: write all three in it, the way a native speaker types it to someone they like${THEY_SPEAK[lang] ? ` (${THEY_SPEAK[lang]})` : ""}, as casual as the person's own messages and never like a translation.`,
    ...(A_DATE[lang] ? [`A date with somebody is ${A_DATE[lang]}.`] : []),
    ...(GENDERED.has(lang) ? [`Unless those messages show whether the person is a man or a woman, pick words that fit both, and never write two endings ("(e)", "o/a").`] : []),
    "The JSON's keys stay as they are.",
  ].join(" ");

/** What the prompt says of the language, with how it answers. `aloud`: face to face in a scene, not texting. */
export function languageRule(lang: LanguageCode, aloud: boolean): string {
  const name = LANGUAGE_NAMES[lang];
  const how = SPOKEN_TO[lang];

  return [
    `You're as at home in ${name} as in English, and ${aloud ? `here you two speak ${name}: what you say and what you do` : `you text this person in ${name}: every message`}, all of it, the way a native speaker your age ${aloud ? "talks" : "texts"}${how ? ` (${how})` : ""}, never like a translation. The same humour, the same voice. Names stay as they are. Say nothing about the language itself.`,
    ...(A_DATE[lang] ? [`A date with somebody is ${A_DATE[lang]}.`] : []),
    ...(GENDERED.has(lang) ? [`Until they've shown whether they're a man or a woman, pick words that fit both, and never write two endings ("(e)", "o/a").`] : []),
  ].join(" ");
}

/** The same once more, the last thing said before it answers. */
export const languageCue = (lang: LanguageCode): string =>
  `(In ${LANGUAGE_NAMES[lang]}${GENDERED.has(lang) ? ', and no word with two endings, like "(e)" or "o/a"' : ""}. The JSON's keys and the feelings' names stay as they are.)`;
