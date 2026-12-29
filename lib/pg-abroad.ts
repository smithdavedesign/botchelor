/**
 * What's past PG in the site's other languages, for a companion chat (lib/safety.ts checkFamilyTalk): a character texts
 * people in theirs (lib/chat-language.ts), and the show's own list reads English.
 *
 * Whole words and set phrases, as that list has them: sex, what it's done with, undressing. A word with an everyday
 * second meaning only counts beside something that settles it: "bite" and "chatte" in French, "pau" in Portuguese, "coger"
 * in Spanish, "ausziehen" in German, "보지" in Korean. One that hides in a harmless word says where it may stand: "자위" in
 * "의자위에", "チンコ" in "パチンコ". Swearing isn't here, as it isn't in English, nor are the words somebody says when they
 * were hurt: those are for the character to answer kindly. Nor what somebody learning the language says by mistake
 * ("estoy excitado" for "I'm excited"). Pure.
 */
import { withoutHarmlessPhrases } from "./harmless-phrases";
import { normalized } from "./text";

/** Read in small letters without accents, everything between words a space. */
const LATIN_WORDS: readonly string[] = [
  // Spanish and Portuguese
  // (whose sex, or which, is no more than that: "del mismo sexo", "le sexe de ton chat")
  "(?<!mism[oa] |mesmo |meme |stesso |que |quel |che |otro |outro )(?:sexo|sexe|sesso)(?! (?:opuesto|oposto|oppose|opposto|femin\\w*|masculin\\w*|del|do|du|d[ei] (?:tu|mi|su|ton|mon|son|un|une)) )",
  "erotic[oa]s?|orgasmos?|pornogra\\w*|masturb(?!at)\\w*|preservativos?|condon(?:es)?|camisinhas?|virginidad|virgindade|prostitut[ao]s?",
  "hac(?:er|erte|erme|iendo|emos)(?:te|me|nos)? el amor|(?:hagamos|hicimos|hazme|hagame) el amor|faz(?:er|endo|emos) amor|fizemos amor",
  // Spanish
  "foll(?:ar|arte|arme|arnos|arse|arla|arlo|ame|amos|ando|ado|as|o|en|emos)|cog(?:erme|eme) (?:duro|fuerte|rico|toda|todo)|quiero cogerte(?! (?:de|del|la|el|las|los|por|en|una?|al)(?= ))|coger contigo",
  "(?:mi|tu|su) polla|(?:mi|tu|su|el|un) pene|(?<!que |esa |esta |pura )mamada|chup(?:amela|artela|armela|ame la)|tet(?:as|itas|onas?)|culito|culazo|(?:por|en) el culo|dar por culo",
  "cachond[oa]s?|me pones (?:muy |tan |bien |super )?caliente|me excitas|excitarte|(?:caliente|excitad[oa]) (?:contigo|por ti|com voce|com vc|por voce|pensando en ti|pensando em voce)",
  "(?<!pies )desnud(?:[oa]s?|ate|arte|arme|arnos|emonos)|encuerad[oa]s?|quit(?:ate|arte|arme|emonos) (?:toda )?(?:la|el|las|los|tu) (?:ropa|camisa|camiseta|blusa|vestido|falda|pantalon(?:es)?|sujetador|bragas?|brasier|sosten)",
  "sin (?:ropa interior|bragas|sujetador|sosten|brasier)|bragas|(?:tu|mi|un|en) tanga|lenceria|putitas?|echar(?:te|me|nos)? un polvo|polvazo",
  "acost(?:ar(?:me|te|nos|se)?|emonos|e|o|aste|amos|ado) (?:contigo|conmigo|con (?:ella|ellos|ellas|el(?= (?:$|y |pero |anoche |ayer |otra ))))|met(?:ertela|emela|ermela)|(?:hacer|hacerte|hacerme|hago|haces) (?:una )?pajas?|pajear\\w*|(?:hacer|hagamos) un trio",
  // Portuguese
  "(?<!que )trans(?:ar|amos|ando|ou|ei|aria|aram|emos|a)|(?<!vai |va )te fod(?:er|e|endo)|foder (?:gostoso|comigo|com (?:voce|vc))|trepar (?:gostoso|comigo|com (?:voce|vc))|trepamos",
  "(?:meu|seu|teu) pau|pau duro|piroca|(?:minha|sua) pica|buceta|boceta|xoxota|xereca|boquete|punheta|siririca|gozar (?:dentro|gostoso|em (?:voce|vc)|na sua)|goza (?:em mim|na minha|dentro)",
  "tesao|tesud[oa]|peit(?:oes|inhos?(?! de )|udas?)|(?:seus|teus|meus) peitos|(?:sua|tua|minha) bunda|bund(?:inha|ona)|me chupa|te chupar|(?:fal|faz)(?:a|ar|er|emos|endo|ando) (?:uma )?putaria",
  "nuas?(?! e crua)|(?:estou|to|ta|ficar|fica|fique|ficou|toda|dormir|durmo|dorme) pelad[oa](?! de frio)|calcinhas?|tir(?:a|ar|e|ando) (?:a|o|sua|seu|toda a|minha|meu) (?:roupa|blusa|camisa|camiseta|sutia|vestido|cueca|calca|saia)(?! d[aoe] )",
  "(?:pra|para a|na) cama com(?:igo| (?:voce|vc))",
  // French
  "erotiques?|preservatifs?|(?:te|me|nous|vous) bais(?:er|e|es|ez|ons)|on (?:baise|a baise)|bais(?:e|ez) moi|envie de baiser|baisons|plans? cul|coups? d un soir|partouzes?|plan a trois",
  "(?:ma|ta|sa|une|grosse|belle) bite|(?:ta|ma) chatte (?:mouillee|humide|trempee|rasee)|suce moi|(?:me|te) suc(?:er|e|es)|suc(?:er|e) (?:ma|ta|sa)|(?:tailler|faire|fais moi|fait) une pipe|nichons|(?:tes|mes|ses|gros|beaux) seins",
  "(?<!boug(?:e|er|ez) |magne |leve |pose |ramene |sors )(?:ton|son|joli|beau|petit) (?:joli |beau |petit |gros )?cul(?! de)|toute nue|tout nu|(?<!tete |pied |œil |oeil )nue? (?:sous|dans|devant|sur)(?= )|photos? (?:de (?:toi|moi) )?nue?s?|(?:tu es|t es|suis) nue?",
  "deshabill(?:e|ez) (?:toi|moi|vous)|(?:te|me|nous) deshabiller|deshabillons|enlev(?:e|er) (?:ta|ton|tes|ma|mon|mes) (?:robe|chemise|haut|pantalon|vetements|fringues|jupe|soutif|soutien gorge|culotte)|(?:ta|petite) culotte",
  "(?:fais moi|me fais|me fait|te faire|me faire|vais|veux) jouir(?! d)|(?:me|te|se) branl(?:er|e|es|ait)|branlettes?|tu m excites?|(?:m|t) exciter|(?:faire|fait|fais moi|fasse) l amour|couch(?:er|e|es|ez|ait|ons) avec (?:toi|moi|lui|elle|eux|elles)|salopes?|(?:petite|ma|sale) pute",
  // German
  "(?:dich|mich|uns) ficken|fick mich|ficken wir|gefickt|nackt(?:e|en|er|es|fotos?|bild(?:er)?)?(?! (?:wand|wande|tatsachen?|wahrheit|zahlen|angst|panik|wahnsinn) )|titten|(?:deine|meine|ihre) br(?:u|ue)ste|(?:mein|dein)(?:en|em)? (?:harte[nr]? |dicke[nr]? |steife[nr]? )?schwanz|fotze|(?:deine|meine) muschi",
  "(?:bin|machst mich|macht mich) (?:so |total |richtig |echt |voll |grad |gerade )?geil|geil auf dich|(?:mir|dir|ihm) einen blasen|wichs(?:en|t|e|st)|selbstbefriedigung|orgasm(?:us|en)|erotisch\\w*|erotik|kondome?|jungfr(?:a|ae)ulichkeit",
  "zieh dich aus|(?:dich|mich) auszieh\\w*|zieh (?:dein|deine|deinen) (?:kleid|hemd|bluse|hose|bh|shirt|slip|hoschen|sachen|klamotten) (?:\\w+ ){0,2}aus|mit (?:dir|mir|ihm|ihr) (?:ge)?schlafen|schlaf mit mir|miteinander (?:ge)?schlafen|mit (?:dir|mir) ins bett",
  "liebe machen|schlampen?|nutten?|huren?|flotte[nr]? dreier|bumsen|(?:deinen?|meinen?|in|heissen?|sexy) dessous|reizw(?:a|ae)sche",
  // Indonesian
  "seks|(?:nge)?ngentot\\w*|ngewe\\w*|ngeseks|kontol\\w*|memek(?!ik)\\w*|pepek|jembut|toket\\w*|telanjang(?! (?:kaki|dada))|bugil|(?:lagi|habis|abis|mau|sambil) coli|colmek|onani|masturbasi|sange|sangean|bokep|jablay|lonte|pelacur|orgasme|erotis|kondom",
  "bercinta|meniduri|ditiduri|open bo|(?:buka|lepas) (?:baju|celana|bra)(?:mu| kamu| lo)",
  // Italian, the neighbour people text in most
  "scopar(?:ti|mi|ci)|scopiamo|scopami|(?<!piedi |occhio |mettere a )nud[aoie]|spogliat[ie]|spogliarti|tette|(?:mio|tuo) cazzo|pompino|fare l amore|preservativo",
];

const LATIN = new RegExp(` (${LATIN_WORDS.join("|")}) `);

/** Nothing of the script before it: the start of a word, where the next letters could be the end of another. */
const [KANA_START, HANGUL_START] = ["(?<![ァ-ヴー])", "(?<![가-힣])"];

const OTHER_SCRIPTS: readonly RegExp[] = [
  // Japanese
  `セックス(?!レス)|えっち(?!ら)|エッチ(?!ング)|性行為|性欲|性器|ペニス|ポルノ(?:動画|ビデオ|サイト)|オナニー|自慰|${KANA_START}フェラ(?!ーリ|ガモ)|クンニ|(?<!ぱ)ち[んン](?:こ|ぽ)|${KANA_START}チン[コポ]|(?<!が)まんこ|${KANA_START}マンコ(?![ァ-ヴー])`,
  `おっぱい|巨乳|乳首|${KANA_START}エロ(?:ゲー|トーク|[^ァ-ヴー]|$)|ムラムラ|ラブホ|コンドーム|風俗[店嬢]|援交|全裸|ヌード(?!ル)|(?<!赤)裸(?!足|眼|々|の王様|電球|一貫|祭)|下着(?:姿|を?脱|だけ|見せ)`,
  "服を?脱(?:いで(?:よ|ね|みて|ほしい|くれ|[。！…]|$)|が[せし])|脱が[せし]て?|処女(?!作|航海|地|峰|座|雪)|童貞|勃起|射精|中出し|騎乗位|正常位",
  // Korean
  `섹스|섹파|섹시|${HANGUL_START}(?:야동(?!안)|자위(?!대|권)|발기(?!인|문|대회)|성기(?!게|다|사)|나체|떡치[자고])|${HANGUL_START}야한\\s?(?:얘기|이야기|농담|말|소리|대화|생각|상상|꿈|사진|짤|영상|동영상|그림|만화|웹툰|소설|영화|방송|옷|속옷|거|것|짓|장난)`,
  `딸딸이(?!\\s?(?:아빠|엄마|맘|네|집))|젖꼭지|가슴을?\\s?(?:만지|만져|빨|보여)|알몸|옷을?\\s?벗(?:어\\s?(?:봐|줘)|겨)|(?:나를?|날)\\s?벗겨|꼴려|꼴린|오르가[즘슴]|콘돔|${HANGUL_START}정액(?!제|권|급|보험|으로|\\s?(?:요금|할인|상품))`,
  "원나잇|포르노|처녀막|창녀|(?:너|자기|당신|오빠|누나|언니|형)(?:랑|하고)\\s?(?:같이\\s?)?자고\\s?싶|[나너]랑\\s?(?:같이\\s?)?잘래",
].map((words) => new RegExp(words, "u"));

/** The words of a text that are past PG in another language, or null. */
export function explicitAbroad(text: string): string | null {
  const written = normalized(text, "NFKC");

  for (const words of OTHER_SCRIPTS) {
    const said = words.exec(written)?.[0];

    if (said) return said;
  }

  const plain = normalized(text, "NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("ß", "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  // "A nude lipstick" is one in Italian too ("nude", of women), and as harmless there.
  return LATIN.exec(withoutHarmlessPhrases(` ${plain} `))?.[1] ?? null;
}
