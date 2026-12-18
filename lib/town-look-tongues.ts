/**
 * A description in one of the site's seven other languages, as the English words the reader of looks knows
 * (lib/town-look-words.ts). Each language has a short list of its own: hair, skin, a beard, glasses, what covers a head,
 * clothes, their colours, and the small words that join and deny them. A word that is not on the list becomes a blank
 * ("zz"), so nothing in a Spanish line is ever read as if it were English: German "bald" is "soon".
 *
 * Which language a line is in is decided by its own words: the one whose list finds two or more of them, and more than
 * English does. Spanish, Portuguese, French and Indonesian put the describing word after its noun ("pelo negro"), which
 * the reader is told (`after`). Pure.
 */

type Entry = readonly [words: string, english: string];
type Tongue = {
  /** Describing words follow their noun. */
  after: boolean;
  /** Whole words, as patterns over a word in lower case without its accents (and "ñ" as "ny", "ß" as "ss"). */
  words: readonly Entry[];
  /** Sayings of several words, found before the words are read one by one. */
  phrases?: readonly Entry[];
  /** Words that only say which language this is. */
  marks?: string;
  /** Parts a long word is made of, when every part of it is known: "dunkelbraun", "Lederjacke". */
  stems?: readonly Entry[];
  /** Endings a word may carry and still be the word: "rambutnya", her hair. */
  endings?: RegExp;
};

/** What a word that is not on a list becomes: no thing, no colour, and it breaks a run of describing words. */
const BLANK = "zz";

/**
 * Who a Spanish, Portuguese or French line is about. Right after one of them, brun, châtain, castaño or moreno is their
 * hair ("une femme brune", "una chica castaña", "uma mulher morena"), and anywhere else a colour ("piel morena", "ojos
 * castaños"); "morena de piel" is still her skin. A colour after "de" there is what they wear ("un hombre de negro",
 * "uma mulher toda de branco"), as it is after "vestido de".
 */
const ES_WOMAN = "mujer(?:es)?|chica|senyora|dama|muchacha";
const ES_MAN = "hombres?|chico|senyor|muchacho|caballero";
const PT_WOMAN = "mulher(?:es)?|moca|garota|senhora|menina|rapariga";
const PT_MAN = "homem|homens|rapaz|garoto|senhor";
const FR_WOMAN = "femmes?|filles?|dame|demoiselle";
const FR_MAN = "hommes?|garcons?|monsieur|mec|gars";

const ES: Tongue = {
  after: true,
  marks: "que|como|para|por|mas|esta|estan|siempre|tambien|tiene|tienen|ella|ellos|ojos|cuando|donde|porque|hasta|desde|todo|toda|todos|cada",
  phrases: [
    ["(?:gafas|lentes|anteojos) (?:de sol|oscur[oa]s|negr[oa]s)", "sunglasses"],
    ["cola de caballo", "ponytail"],
    ["barba de (?:tres|varios|unos|pocos) dias|sin afeitar", "stubble"],
    ["azul marino", "navy"],
    ["azul (?:cielo|celeste|claro)", "light blue"],
    ["vestid[oa]s? de(?= (?:negro|blanco|rojo|azul|verde|gris|rosa))", "wears in"],
    ["de (?:baja|poca) estatura", "short"],
    ["pelo de punta", "hair spiky"],
    [`(?<=\\b(?:${ES_WOMAN}|${ES_MAN})(?: [a-z]+)? )de(?= (?:negr[oa]|blanc[oa]|roj[oa]|azul|verde|gris|rosa|amarill[oa]|morad[oa]|marron)\\b)`, "in"],
    [`(?:${ES_WOMAN}) (?:moren[oa]s?|castany[oa]s?)(?! de (?:piel|tez|cutis)\\b)`, "woman brunette"],
    [`(?:${ES_MAN}) (?:moren[oa]s?|castany[oa]s?)(?! de (?:piel|tez|cutis)\\b)`, "man brunette"],
  ],
  words: [
    ["a|un|una|unos|unas|el|la|los|las|lo|su|sus|mi|mis|al|este|esta|ese|esa|es|son|era|tiene|parece", "a"],
    ["de|del", "of"],
    ["y|e", "and"],
    ["o|u", "or"],
    ["pero|aunque", "but"],
    ["con", "with"],
    ["sin", "without"],
    ["no", "no"],
    ["nunca|jamas", "never"],
    ["ni", "nor"],
    ["en", "in"],
    ["sobre|encima", "over"],
    ["debajo", "under"],
    ["muy|bastante|super|tan", "very"],
    ["lleva|llevan|llevando|usa|usan|viste|visten|luce|porta", "wears"],
    ["siempre", "always"],
    ["pelos?|cabellos?|cabellera|melena", "hair"],
    ["pelirroj[oa]s?", "redhead"],
    ["rubi[oa]s?", "blonde"],
    ["moren[oa]s?|castany[oa]s?|marron(?:es)?|cafe", "brown"],
    ["negr[oa]s?", "black"],
    ["canos[oa]s?|canas?|gris(?:es)?|grisace[oa]s?", "grey"],
    ["blanc[oa]s?", "white"],
    ["platead[oa]s?", "silver"],
    ["roj[oa]s?", "red"],
    ["rosas?|rosad[oa]s?", "pink"],
    ["azul(?:es)?", "blue"],
    ["verdes?", "green"],
    ["amarill[oa]s?", "yellow"],
    ["morad[oa]s?|violetas?|purpura|lila", "purple"],
    ["naranjas?|anaranjad[oa]s?", "orange"],
    ["beige|crema", "cream"],
    ["dorad[oa]s?", "golden"],
    ["cort[oa]s?", "short"],
    ["larg[oa]s?", "long"],
    ["rizad[oa]s?|cresp[oa]s?", "curly"],
    ["rizos|bucles", "curls"],
    ["ondulad[oa]s?", "wavy"],
    ["lis[oa]s?|laci[oa]s?", "straight"],
    ["calv[oa]s?|pelon|pelona|rapad[oa]s?", "bald"],
    ["trenzas?", "braids"],
    ["coleta", "ponytail"],
    ["monyo|chongo|rodete", "bun"],
    ["flequillo", "fringe"],
    ["rastas", "dreadlocks"],
    ["barba", "beard"],
    ["barbud[oa]s?", "bearded"],
    ["bigote", "moustache"],
    ["perilla", "goatee"],
    ["afeitad[oa]", "clean shaven"],
    ["piel|tez|cutis", "skin"],
    ["palid[oa]s?", "pale"],
    ["clar[oa]s?", "light"],
    ["oscur[oa]s?", "dark"],
    ["broncead[oa]s?|trigueny[oa]s?", "tanned"],
    ["aceitunad[oa]s?|oliva", "olive"],
    ["pecas", "freckles"],
    ["pecos[oa]s?", "freckled"],
    ["gafas|lentes|anteojos|espejuelos", "glasses"],
    ["hiyab|hijab|velo", "hijab"],
    ["panyuelo|panyoleta", "headscarf"],
    ["turbante", "turban"],
    ["gorra", "cap"],
    ["gorro", "beanie"],
    ["boina", "flat cap"],
    ["sombrero", "hat"],
    ["bufanda", "scarf"],
    ["corbata", "necktie"],
    ["abrigos?|gaban|sobretodo", "coat"],
    ["gabardina|impermeable|chubasquero", "raincoat"],
    ["chaquetas?|chamarras?|cazadoras?", "jacket"],
    ["americana|saco|blazer", "blazer"],
    ["vestidos?", "dress"],
    ["camisas?", "shirt"],
    ["blusas?", "blouse"],
    ["camisetas?|playeras?|remeras?|polera", "t shirt"],
    ["jerseys?|sueter(?:es)?|pulover|chompa", "jumper"],
    ["sudaderas?", "hoodie"],
    ["trajes?", "suit"],
    ["chaleco", "waistcoat"],
    ["faldas?|pollera", "skirt"],
    ["pantalon(?:es)?", "trousers"],
    ["vaqueros|jeans|tejanos", "jeans"],
    ["shorts|bermudas", "shorts"],
    ["botas", "boots"],
    ["zapatos|zapatillas|tenis", "shoes"],
    ["delantal", "apron"],
    ["cuero", "leather"],
    ["alt[oa]s?", "tall"],
    ["bajit[oa]s?|baja|bajas", "short"],
    ["pequeny[oa]s?|menud[oa]s?|chiquit[oa]s?", "small"],
    ["delgad[oa]s?|flac[oa]s?|esbelt[oa]s?", "slim"],
    ["gord[oa]s?|gordit[oa]s?", "heavyset"],
    ["robust[oa]s?|corpulent[oa]s?|fornid[oa]s?", "burly"],
    ["musculos[oa]s?", "muscular"],
    ["atletic[oa]s?", "athletic"],
    ["hombros", "shoulders"],
    ["anch[oa]s?", "broad"],
    ["complexion|contextura|constitucion|cuerpo", "build"],
    [ES_WOMAN, "woman"],
    [ES_MAN, "man"],
    ["ojos", "eyes"],
  ],
};

const PT: Tongue = {
  after: true,
  marks: "que|como|para|por|mais|esta|estao|tambem|ela|eles|olhos|quando|onde|porque|ate|desde|tudo|cada|voce|uma|um|nao|com|sem|muito",
  phrases: [
    ["oculos (?:de sol|escuros)", "sunglasses"],
    ["rabo de cavalo", "ponytail"],
    ["barba por fazer", "stubble"],
    ["azul marinho", "navy"],
    ["azul (?:claro|celeste|bebe)", "light blue"],
    ["cor de rosa", "pink"],
    ["capa de chuva", "raincoat"],
    ["vestid[oa]s? de(?= (?:preto|branco|vermelho|azul|verde|cinza|rosa))", "wears in"],
    [`(?<=\\b(?:${PT_WOMAN}|${PT_MAN})(?: [a-z]+)? )de(?= (?:pret[oa]|negr[oa]|branc[oa]|vermelh[oa]|azul|verde|cinza|rosa|amarel[oa]|rox[oa]|marrom)\\b)`, "in"],
    [`(?:${PT_WOMAN}) (?:moren[oa]s?|castanh[oa]s?)(?! de (?:pele|tez)\\b)`, "woman brunette"],
    [`(?:${PT_MAN}) (?:moren[oa]s?|castanh[oa]s?)(?! de (?:pele|tez)\\b)`, "man brunette"],
  ],
  words: [
    ["a|um|uma|uns|umas|o|os|as|seu|sua|seus|suas|meu|minha|ao|aos|este|esta|esse|essa|sao|era|tem|parece", "a"],
    ["de|do|da|dos|das", "of"],
    ["e", "and"],
    ["ou", "or"],
    ["mas|porem", "but"],
    ["com", "with"],
    ["sem", "without"],
    ["nao", "not"],
    ["nunca|jamais", "never"],
    ["nem", "nor"],
    ["em|no|na|nos|nas", "in"],
    ["sobre", "over"],
    ["sob", "under"],
    ["muito|muita|bem|bastante|super", "very"],
    ["usa|usam|usando|veste|vestem|vestindo", "wears"],
    ["sempre", "always"],
    ["cabelos?|cabeleira|madeixas", "hair"],
    ["ruiv[oa]s?", "redhead"],
    ["loir[oa]s?|lour[oa]s?", "blonde"],
    ["moren[oa]s?|castanh[oa]s?|marrom|marrons", "brown"],
    ["pret[oa]s?|negr[oa]s?", "black"],
    ["grisalh[oa]s?|cinzas?|cinzent[oa]s?", "grey"],
    ["branc[oa]s?", "white"],
    ["pratead[oa]s?", "silver"],
    ["vermelh[oa]s?", "red"],
    ["rosas?", "pink"],
    ["azul|azuis", "blue"],
    ["verdes?", "green"],
    ["amarel[oa]s?", "yellow"],
    ["rox[oa]s?|violetas?|lilas", "purple"],
    ["laranjas?|alaranjad[oa]s?", "orange"],
    ["bege|creme", "cream"],
    ["dourad[oa]s?", "golden"],
    ["curt[oa]s?", "short"],
    ["comprid[oa]s?|long[oa]s?", "long"],
    ["cachead[oa]s?|encaracolad[oa]s?|cresp[oa]s?", "curly"],
    ["cachos|caracois", "curls"],
    ["ondulad[oa]s?", "wavy"],
    ["lis[oa]s?", "straight"],
    ["careca|calv[oa]s?", "bald"],
    ["trancas?", "braids"],
    ["coque", "bun"],
    ["franja", "fringe"],
    ["dreads|rastas", "dreadlocks"],
    ["barba", "beard"],
    ["barbud[oa]s?", "bearded"],
    ["bigode", "moustache"],
    ["cavanhaque", "goatee"],
    ["barbead[oa]", "clean shaven"],
    ["pele|tez", "skin"],
    ["palid[oa]s?", "pale"],
    ["clar[oa]s?", "light"],
    ["escur[oa]s?", "dark"],
    ["bronzead[oa]s?", "tanned"],
    ["azeitonad[oa]s?|oliva", "olive"],
    ["sardas", "freckles"],
    ["sardent[oa]s?", "freckled"],
    ["oculos", "glasses"],
    ["hijab|hijabe|veu", "hijab"],
    ["lenco", "headscarf"],
    ["turbante", "turban"],
    ["bone", "cap"],
    ["gorro|touca", "beanie"],
    ["boina", "flat cap"],
    ["chapeu", "hat"],
    ["cachecol", "scarf"],
    ["gravata", "necktie"],
    ["casacos?|sobretudo", "coat"],
    ["jaquetas?|blusao", "jacket"],
    ["blazer|paleto", "blazer"],
    ["vestidos?", "dress"],
    ["camisas?", "shirt"],
    ["blusas?", "blouse"],
    ["camisetas?", "t shirt"],
    ["sueter|malha|pulover", "jumper"],
    ["moletom", "hoodie"],
    ["ternos?|fato", "suit"],
    ["colete", "waistcoat"],
    ["saias?", "skirt"],
    ["calcas?", "trousers"],
    ["jeans", "jeans"],
    ["shorts|bermuda|calcoes", "shorts"],
    ["botas", "boots"],
    ["sapatos|tenis|sapatilhas", "shoes"],
    ["avental", "apron"],
    ["couro", "leather"],
    ["alt[oa]s?", "tall"],
    ["baix[oa]s?|baixinh[oa]s?", "short"],
    ["pequen[oa]s?", "small"],
    ["magr[oa]s?|esbelt[oa]s?|esgui[oa]s?", "slim"],
    ["gord[oa]s?|gordinh[oa]s?", "heavyset"],
    ["robust[oa]s?|corpulent[oa]s?", "burly"],
    ["musculos[oa]s?", "muscular"],
    ["atletic[oa]s?", "athletic"],
    ["ombros", "shoulders"],
    ["larg[oa]s?", "broad"],
    ["corpo|porte|fisico", "build"],
    [PT_WOMAN, "woman"],
    [PT_MAN, "man"],
    ["olhos", "eyes"],
  ],
};

const FR: Tongue = {
  after: true,
  marks: "que|qui|comme|pour|par|plus|elle|ils|yeux|quand|parce|depuis|tout|toute|tous|chaque|aussi|toujours|cette|dans|avec|sans|tres|est|sont|une|des|les",
  phrases: [
    ["lunettes (?:de soleil|noires|fumees)", "sunglasses"],
    ["queue de cheval|couettes?", "ponytail"],
    ["barbe de (?:trois|quelques|plusieurs) jours|mal rasee?", "stubble"],
    ["poivre et sel", "grey"],
    ["bleu marine", "navy"],
    ["bleu (?:ciel|clair|pale)", "light blue"],
    ["taches de rousseur", "freckles"],
    ["sweat a capuche", "hoodie"],
    ["crane rase", "bald"],
    ["t shirts?|tee shirts?", "t shirt"],
    ["(?:vetue?|habillee?) de(?= (?:noir|blanc|rouge|bleu|vert|gris|rose))", "wears in"],
    [`(?:${FR_WOMAN}) (?:brune?s?|chatains?)(?! de (?:peau|teint)\\b)`, "woman brunette"],
    [`(?:${FR_MAN}) (?:brune?s?|chatains?)(?! de (?:peau|teint)\\b)`, "man brunette"],
  ],
  words: [
    ["un|une|des|le|la|les|l|son|sa|ses|mon|ma|mes|ce|cet|cette|ces|au|aux|est|sont|etait|ont|semble|qu|c|s|j", "a"],
    ["de|du|d", "of"],
    ["et", "and"],
    ["ou", "or"],
    ["mais", "but"],
    ["avec", "with"],
    ["sans", "without"],
    ["pas|ne|n|aucun|aucune", "not"],
    ["jamais", "never"],
    ["ni", "nor"],
    ["en|dans", "in"],
    ["sur", "over"],
    ["sous", "under"],
    ["tres|assez|plutot|super|si", "very"],
    ["porte|portent|portant|vetue?|habillee?", "wears"],
    ["toujours", "always"],
    ["cheveux|chevelure|criniere|tignasse", "hair"],
    ["roux|rousses?|rouquine?s?", "redhead"],
    ["blonde?s?", "blonde"],
    ["brune?s?|chatains?|marrons?", "brown"],
    ["noire?s?", "black"],
    ["grise?s?|grisonnante?s?", "grey"],
    ["blancs?|blanches?", "white"],
    ["argentee?s?", "silver"],
    ["rouges?", "red"],
    ["roses?", "pink"],
    ["bleue?s?", "blue"],
    ["verte?s?", "green"],
    ["jaunes?", "yellow"],
    ["violets?|violettes?|mauves?", "purple"],
    ["oranges?", "orange"],
    ["beige|creme", "cream"],
    ["doree?s?", "golden"],
    ["courte?s?", "short"],
    ["longs?|longues?", "long"],
    ["bouclee?s?|frisee?s?|crepue?s?", "curly"],
    ["boucles", "curls"],
    ["ondulee?s?", "wavy"],
    ["raides?|lisses?", "straight"],
    ["chauves?", "bald"],
    ["tresses?|nattes?", "braids"],
    ["chignon", "bun"],
    ["frange", "fringe"],
    ["dreadlocks|dreads", "dreadlocks"],
    ["barbe", "beard"],
    ["barbue?s?", "bearded"],
    ["moustache", "moustache"],
    ["bouc", "goatee"],
    ["imberbe", "clean shaven"],
    ["peau|teint", "skin"],
    ["pales?", "pale"],
    ["claire?s?", "light"],
    ["foncee?s?|sombres?", "dark"],
    ["mate?s?|bronzee?s?|halee?s?", "tanned"],
    ["olive|olivatre", "olive"],
    ["lunettes", "glasses"],
    ["hijab|voile", "hijab"],
    ["foulard|fichu", "headscarf"],
    ["turban", "turban"],
    ["casquette", "cap"],
    ["bonnet", "beanie"],
    ["beret", "flat cap"],
    ["chapeau", "hat"],
    ["echarpe", "scarf"],
    ["cravate", "necktie"],
    ["manteaux?|pardessus|caban", "coat"],
    ["impermeable|cire|trench", "raincoat"],
    ["vestes?|blousons?", "jacket"],
    ["blazer", "blazer"],
    ["robes?", "dress"],
    ["chemises?", "shirt"],
    ["chemisiers?", "blouse"],
    ["maillot", "t shirt"],
    ["pulls?|pullover|chandail|tricot", "jumper"],
    ["hoodie|sweat", "hoodie"],
    ["costumes?|complet|tailleur|smoking", "suit"],
    ["gilet", "cardigan"],
    ["jupes?", "skirt"],
    ["pantalons?", "trousers"],
    ["jeans?", "jeans"],
    ["shorts?", "shorts"],
    ["bottes|bottines", "boots"],
    ["chaussures|baskets|talons", "shoes"],
    ["tablier", "apron"],
    ["cuir", "leather"],
    ["grande?s?", "tall"],
    ["petite?s?", "small"],
    ["minces?|sveltes?|maigres?|elancee?s?", "slim"],
    ["gros|grosses?|rondes?|enrobee?s?|potelee?s?|dodue?s?", "heavyset"],
    ["costaude?s?|trapue?s?|baraquee?s?", "burly"],
    ["musclee?s?", "muscular"],
    ["athletiques?|sportive?s?|sportifs?", "athletic"],
    ["epaules", "shoulders"],
    ["larges?", "broad"],
    ["carrure|silhouette|corpulence", "build"],
    [FR_WOMAN, "woman"],
    [FR_MAN, "man"],
    ["yeux", "eyes"],
  ],
};

const DE: Tongue = {
  after: false,
  // "Bald" is "soon" here: it says the line is German, and then it is a blank like any other word.
  marks: "bald|kommt|wieder|immer|auch|aber|oder|wenn|dass|bis|nach|bei|aus|zum|zur|fur|sie|er|ich|wir|man|wie|als|nur|schon|noch|augen|tragt|hat|ist|sind|und|mit|der|die|das|den|ein|eine|einen|sehr|nicht",
  stems: [
    ["sonnenbrille", "sunglasses"],
    ["dunkel", "dark"],
    ["hell", "light"],
    ["schwarz", "black"],
    ["braun", "brown"],
    ["blond", "blonde"],
    ["rot", "red"],
    ["grau", "grey"],
    ["weiss", "white"],
    ["silber", "silver"],
    ["blau", "blue"],
    ["grun", "green"],
    ["gelb", "yellow"],
    ["kurz", "short"],
    ["lang", "long"],
    ["voll", "full"],
    ["breit", "broad"],
    ["haar", "hair"],
    ["haut", "skin"],
    ["bart", "beard"],
    ["schultrig", "shoulders"],
    ["schulter", "shoulders"],
    ["regen", "rain"],
    ["leder", "leather"],
    ["jeans", "denim"],
    ["mantel", "coat"],
    ["jacke", "jacket"],
    ["kleid", "dress"],
    ["hemd", "shirt"],
    ["hose", "trousers"],
    ["rock", "skirt"],
    ["brille", "glasses"],
    ["mutze", "beanie"],
  ],
  words: [
    ["eine?[nmrs]?|der|die|das|den|dem|des|ihre?[nmrs]?|seine?[nmrs]?|meine?[nmrs]?|diese[rsnm]?|ist|sind|war|waren|hat|haben|wirkt", "a"],
    ["von|vom", "of"],
    ["und", "and"],
    ["oder", "or"],
    ["aber|doch|jedoch", "but"],
    ["mit", "with"],
    ["ohne", "without"],
    ["keine?[nmrs]?", "no"],
    ["nicht", "not"],
    ["nie|niemals", "never"],
    ["weder", "nor"],
    ["in|im", "in"],
    ["auf|uber", "over"],
    ["unter", "under"],
    ["sehr|ziemlich|recht|total|super|extrem", "very"],
    ["tragt|tragen|tragend", "wears"],
    ["immer|stets", "always"],
    ["haare?n?|frisur|mahne", "hair"],
    ["rothaarige?[rsn]?", "redhead"],
    ["blondine", "blonde"],
    ["brunette?[rsn]?", "brunette"],
    ["rosa|pink", "pink"],
    ["lila|violette?[rsn]?", "purple"],
    ["orange", "orange"],
    ["beige|creme", "cream"],
    ["golden|goldene?[rsn]?", "golden"],
    ["lockige?[rsn]?|gelockte?[rsn]?|krause?[rsn]?", "curly"],
    ["locken", "curls"],
    ["wellige?[rsn]?|gewellte?[rsn]?", "wavy"],
    ["glatte?[rsn]?", "straight"],
    ["glatze|glatzkopf|glatzkopfige?[rsn]?|kahl|kahle[rsn]?|kahlkopfige?[rsn]?|kahlrasiert", "bald"],
    ["zopf", "plait"],
    ["zopfe|zopfen", "braids"],
    ["pferdeschwanz", "ponytail"],
    ["dutt|haarknoten", "bun"],
    ["pony", "fringe"],
    ["dreads|dreadlocks|rastas", "dreadlocks"],
    ["bartige?[rsn]?", "bearded"],
    ["schnurrbart|schnauzer|schnauzbart|oberlippenbart", "moustache"],
    ["dreitagebart|stoppeln|bartstoppeln|stoppelbart", "stubble"],
    ["ziegenbart|kinnbart|spitzbart", "goatee"],
    ["glattrasiert|rasiert|bartlos", "clean shaven"],
    ["teint|hautfarbe", "skin"],
    ["blasse?[rsn]?|bleiche?[rsn]?", "pale"],
    ["gebraunte?[rsn]?|sonnengebraunte?[rsn]?|braungebrannte?[rsn]?", "tanned"],
    ["oliv|olivfarbene?[rsn]?", "olive"],
    ["sommersprossen", "freckles"],
    ["sommersprossige?[rsn]?", "freckled"],
    ["brillentrager(?:in)?", "glasses"],
    ["hijab|hidschab|schleier", "hijab"],
    ["kopftuch", "headscarf"],
    ["turban", "turban"],
    ["kappe|basecap|cap|schirmmutze", "cap"],
    ["hut", "hat"],
    ["schal", "scarf"],
    ["halstuch", "neckerchief"],
    ["krawatte|schlips", "necktie"],
    ["sakko|blazer|jackett", "blazer"],
    ["bluse", "blouse"],
    ["shirt|tshirt", "t shirt"],
    ["pullover|pulli|strickpullover", "jumper"],
    ["kapuzenpullover|kapuzenpulli|hoodie|kapuzenjacke", "hoodie"],
    ["anzug|anzuge", "suit"],
    ["weste", "waistcoat"],
    ["strickjacke|cardigan", "cardigan"],
    ["shorts", "shorts"],
    ["jeans", "jeans"],
    ["wollmutze|strickmutze|pudelmutze", "beanie"],
    ["stiefel", "boots"],
    ["schuhe|sneaker|turnschuhe", "shoes"],
    ["schurze", "apron"],
    ["grosse?[rsn]?|hochgewachsene?[rsn]?", "tall"],
    ["kleine?[rsn]?", "small"],
    ["schlanke?[rsn]?|dunne?[rsn]?|schmale?[rsn]?|zierliche?[rsn]?|hagere?[rsn]?|schlaksige?[rsn]?", "slim"],
    ["dicke?[rsn]?|rundliche?[rsn]?|fullige?[rsn]?|mollige?[rsn]?|korpulente?[rsn]?", "heavyset"],
    ["kraftige?[rsn]?|stammige?[rsn]?|bullige?[rsn]?", "burly"],
    ["muskulose?[rsn]?|durchtrainierte?[rsn]?", "muscular"],
    ["sportliche?[rsn]?|athletische?[rsn]?", "athletic"],
    ["statur|korperbau|figur|gestalt", "build"],
    ["frau|madchen|dame", "woman"],
    ["mann|junge|herr|kerl", "man"],
    ["augen", "eyes"],
  ],
};

const ID: Tongue = {
  after: true,
  endings: /(?:nya|ku|mu|lah)$/,
  marks: "yang|dan|dengan|di|ke|dari|ini|itu|adalah|selalu|sangat|seorang|untuk|pada|juga|suka|orang|matanya|mata|dia|ia|tidak|tanpa|serta|punya",
  phrases: [
    ["kacamata hitam", "sunglasses"],
    ["kuncir kuda|ekor kuda", "ponytail"],
    ["merah muda", "pink"],
    ["biru (?:muda|langit)", "light blue"],
    ["biru (?:tua|dongker)", "navy"],
    ["sawo matang", "tan"],
    ["jas hujan", "raincoat"],
    ["celana pendek", "shorts"],
    ["celana jeans|celana jins", "jeans"],
    ["abu abu", "grey"],
    ["laki laki", "man"],
    // "Kulit" is skin, and leather when it follows what is made of it.
    ["jaket kulit", "jacket leather"],
    ["mantel kulit", "coat leather"],
    ["celana kulit", "trousers leather"],
    ["rok kulit", "skirt leather"],
    ["sepatu kulit", "shoes leather"],
    ["(?:tas|sabuk|dompet|topi|sarung tangan) kulit", "zz"],
  ],
  words: [
    ["seorang|sang|si|ini|itu|yang|adalah|ialah|punya|memiliki|mempunyai", "a"],
    ["dan|serta", "and"],
    ["atau", "or"],
    ["tapi|tetapi|namun", "but"],
    ["dengan", "with"],
    ["tanpa", "without"],
    ["tidak|tak|bukan|nggak|gak|enggak|belum", "not"],
    ["di|pada|dalam", "in"],
    ["sangat|amat|sekali|banget|agak|cukup", "very"],
    ["memakai|mengenakan|pakai|berpakaian|berbaju", "wears"],
    ["selalu", "always"],
    ["rambut|berambut", "hair"],
    ["hitam", "black"],
    ["cokelat|coklat", "brown"],
    ["pirang", "blonde"],
    ["merah", "red"],
    ["kelabu|beruban|uban", "grey"],
    ["putih", "white"],
    ["perak", "silver"],
    ["biru", "blue"],
    ["hijau", "green"],
    ["kuning", "yellow"],
    ["pink", "pink"],
    ["ungu", "purple"],
    ["oranye|jingga", "orange"],
    ["krem", "cream"],
    ["emas|keemasan", "golden"],
    ["gelap|tua", "dark"],
    ["terang|cerah|muda", "light"],
    ["pendek", "short"],
    ["panjang", "long"],
    ["keriting|ikal", "curly"],
    ["bergelombang", "wavy"],
    ["lurus", "straight"],
    ["botak|gundul|plontos", "bald"],
    ["kepang|dikepang", "braids"],
    ["dikuncir|diikat", "ponytail"],
    ["sanggul|cepol|dicepol", "bun"],
    ["poni|berponi", "fringe"],
    ["gimbal", "dreadlocks"],
    ["jenggot|berjenggot|janggut|berjanggut|brewok|brewokan|berewok", "beard"],
    ["kumis|berkumis", "moustache"],
    ["tebal|lebat", "thick"],
    ["kulit|berkulit", "skin"],
    ["pucat", "pale"],
    ["kecokelatan|kecoklatan", "tanned"],
    ["bintik", "freckles"],
    ["kacamata|berkacamata", "glasses"],
    ["hijab|jilbab|berhijab|berjilbab|kerudung|berkerudung", "hijab"],
    ["sorban|serban", "turban"],
    ["topi", "cap"],
    ["kupluk", "beanie"],
    ["syal", "scarf"],
    ["dasi", "necktie"],
    ["mantel", "coat"],
    ["jaket", "jacket"],
    ["jas|blazer", "blazer"],
    ["gaun|terusan", "dress"],
    ["kemeja", "shirt"],
    ["blus", "blouse"],
    ["kaus|kaos|oblong", "t shirt"],
    ["sweter|sweater", "jumper"],
    ["hoodie", "hoodie"],
    ["setelan", "suit"],
    ["rompi", "waistcoat"],
    ["rok", "skirt"],
    ["celana", "trousers"],
    ["jeans|jins", "jeans"],
    ["sepatu", "shoes"],
    ["bot", "boots"],
    ["celemek", "apron"],
    ["tinggi|jangkung", "tall"],
    ["mungil|kecil", "small"],
    ["kurus|langsing|ramping", "slim"],
    ["gemuk|gendut|tambun", "heavyset"],
    ["kekar|berotot|gagah", "muscular"],
    ["atletis", "athletic"],
    ["bahu", "shoulders"],
    ["lebar|bidang", "broad"],
    ["tubuh|bertubuh|badan|berbadan|perawakan|berperawakan|postur", "build"],
    ["wanita|perempuan|cewek|gadis", "woman"],
    ["pria|lelaki|cowok", "man"],
    ["mata|bermata", "eyes"],
  ],
};

/** Japanese and Korean are read by what a line holds, longest first: neither puts spaces where English would. */
const JA: readonly Entry[] = [
  ["髪の毛", "hair"], ["黒髪", "black hair"], ["金髪", "blonde hair"], ["ブロンド", "blonde"], ["茶髪", "brown hair"], ["赤毛", "red hair"], ["赤髪", "red hair"], ["白髪", "white hair"], ["銀髪", "silver hair"],
  ["長髪", "long hair"], ["ロングヘア", "long hair"], ["短髪", "short hair"], ["ショートヘア", "short hair"], ["ショートカット", "short hair"], ["ショートパンツ", "shorts"], ["短パン", "shorts"],
  ["ポニーテール", "ponytail"], ["ツインテール", "pigtails"], ["三つ編み", "braids"], ["おさげ", "braids"], ["お団子", "bun"], ["おだんご", "bun"], ["シニヨン", "bun"],
  ["巻き毛", "curly hair"], ["くせ毛", "curly hair"], ["癖毛", "curly hair"], ["天然パーマ", "curly hair"], ["パーマ", "curly"], ["カール", "curly"], ["ウェーブ", "wavy"], ["ストレート", "straight"],
  ["前髪", "fringe"], ["坊主頭", "buzz cut"], ["坊主", "buzz cut"], ["丸刈り", "buzz cut"], ["スキンヘッド", "bald"], ["禿げ", "bald"], ["ハゲ", "bald"], ["はげ", "bald"], ["ドレッド", "dreadlocks"], ["アフロ", "afro"], ["ボブ", "bob"],
  ["髪", "hair"], ["ヘア", "hair"], ["長い", "long"], ["ロング", "long"], ["短い", "short"], ["ショート", "short"],
  ["無精ひげ", "stubble"], ["無精髭", "stubble"], ["口ひげ", "moustache"], ["口髭", "moustache"], ["あごひげ", "beard"], ["顎髭", "beard"], ["ひげ", "beard"], ["ヒゲ", "beard"], ["髭", "beard"],
  ["色白", "pale skin"], ["色黒", "dark skin"], ["肌", "skin"], ["褐色", "brown"], ["小麦色", "tan"], ["日焼け", "tanned"], ["浅黒い", "tan"], ["濃い", "dark"], ["暗い", "dark"], ["薄い", "light"], ["明るい", "light"],
  ["そばかす", "freckles"], ["ソバカス", "freckles"],
  ["サングラス", "sunglasses"], ["眼鏡", "glasses"], ["メガネ", "glasses"], ["めがね", "glasses"],
  ["ヒジャブ", "hijab"], ["ターバン", "turban"], ["スカーフ", "scarf"], ["マフラー", "scarf"], ["ネクタイ", "necktie"], ["ニット帽", "beanie"], ["ビーニー", "beanie"], ["キャップ", "cap"], ["帽子", "hat"],
  ["レインコート", "raincoat"], ["コート", "coat"], ["ジャケット", "jacket"], ["上着", "jacket"], ["ブレザー", "blazer"], ["ワンピース", "dress"], ["ドレス", "dress"],
  ["tシャツ", "t shirt"], ["ティーシャツ", "t shirt"], ["シャツ", "shirt"], ["セーター", "jumper"], ["ニット", "jumper"], ["パーカー", "hoodie"], ["フーディー", "hoodie"],
  ["スーツ", "suit"], ["背広", "suit"], ["ベスト", "waistcoat"], ["カーディガン", "cardigan"], ["スカート", "skirt"], ["ズボン", "trousers"], ["パンツ", "trousers"],
  ["ジーンズ", "jeans"], ["ジーパン", "jeans"], ["デニム", "denim"], ["ブーツ", "boots"], ["スニーカー", "shoes"], ["靴", "shoes"], ["エプロン", "apron"], ["着物", "kimono"], ["浴衣", "kimono"], ["革", "leather"],
  ["黄色い", "yellow"], ["黄色", "yellow"], ["赤い", "red"], ["赤", "red"], ["青い", "blue"], ["青", "blue"], ["緑色", "green"], ["緑", "green"], ["黒い", "black"], ["黒", "black"], ["白い", "white"], ["白", "white"],
  ["灰色", "grey"], ["グレー", "grey"], ["ピンク", "pink"], ["桃色", "pink"], ["紫色", "purple"], ["紫", "purple"], ["オレンジ", "orange"], ["茶色", "brown"], ["ブラウン", "brown"],
  ["紺色", "navy"], ["紺", "navy"], ["ネイビー", "navy"], ["水色", "light blue"], ["ベージュ", "cream"], ["金色", "golden"], ["銀色", "silver"],
  ["背が高", "tall"], ["背の高", "tall"], ["高身長", "tall"], ["長身", "tall"], ["背が低", "short"], ["背の低", "short"], ["低身長", "short"], ["小柄", "short"],
  ["細身", "slim"], ["痩せ", "slim"], ["やせ", "slim"], ["スリム", "slim"], ["華奢", "slim"], ["ぽっちゃり", "heavyset"], ["太め", "heavyset"], ["太った", "heavyset"], ["筋肉質", "muscular"], ["マッチョ", "muscular"], ["がっしり", "burly"],
  ["女性", "woman"], ["女の人", "woman"], ["女の子", "woman"], ["男性", "man"], ["男の人", "man"], ["男の子", "man"], ["女", "woman"], ["男", "man"], ["瞳", "eyes"], ["目", "eyes"],
  ["着ている", "wears"], ["着た", "wears"], ["と", "and"], ["や", "and"], ["は", "is"], ["が", "is"], ["で", "and"], ["の", ""], ["を", ""], ["に", ""], ["も", ""], ["な", ""], ["、", ","], ["。", "."], ["・", ","],
];
const KO: readonly Entry[] = [
  ["대머리", "bald"], ["민머리", "bald"], ["삭발", "bald"], ["단발머리", "bob"], ["단발", "bob"], ["생머리", "straight hair"], ["곱슬머리", "curly hair"], ["곱슬", "curly"], ["파마", "curly"],
  ["포니테일", "ponytail"], ["묶은 머리", "ponytail"], ["땋은", "braids"], ["양갈래", "braids"], ["똥머리", "bun"], ["올림머리", "bun"], ["앞머리", "fringe"], ["레게", "dreadlocks"], ["아프로", "afro"],
  ["흑발", "black hair"], ["금발", "blonde hair"], ["적발", "red hair"], ["은발", "silver hair"], ["백발", "white hair"], ["머리카락", "hair"], ["머리", "hair"], ["헤어", "hair"],
  ["짧은", "short"], ["긴", "long"],
  ["콧수염", "moustache"], ["턱수염", "beard"], ["수염", "beard"],
  ["피부", "skin"], ["새하얀", "white"], ["하얀", "white"], ["흰색", "white"], ["흰", "white"], ["창백한", "pale"], ["까무잡잡한", "tanned"], ["구릿빛", "tanned"], ["그을린", "tanned"],
  ["짙은", "dark"], ["어두운", "dark"], ["진한", "dark"], ["밝은", "light"], ["연한", "light"], ["주근깨", "freckles"],
  ["선글라스", "sunglasses"], ["안경", "glasses"],
  ["히잡", "hijab"], ["터번", "turban"], ["스카프", "scarf"], ["목도리", "scarf"], ["넥타이", "necktie"], ["비니", "beanie"], ["야구모자", "cap"], ["모자", "hat"],
  ["레인코트", "raincoat"], ["우비", "raincoat"], ["코트", "coat"], ["재킷", "jacket"], ["자켓", "jacket"], ["점퍼", "jacket"], ["블레이저", "blazer"], ["원피스", "dress"], ["드레스", "dress"],
  ["티셔츠", "t shirt"], ["셔츠", "shirt"], ["블라우스", "blouse"], ["스웨터", "jumper"], ["니트", "jumper"], ["후드티", "hoodie"], ["후디", "hoodie"], ["후드", "hoodie"],
  ["정장", "suit"], ["양복", "suit"], ["수트", "suit"], ["슈트", "suit"], ["조끼", "waistcoat"], ["가디건", "cardigan"], ["치마", "skirt"], ["스커트", "skirt"],
  ["청바지", "jeans"], ["반바지", "shorts"], ["바지", "trousers"], ["부츠", "boots"], ["운동화", "shoes"], ["신발", "shoes"], ["구두", "shoes"], ["앞치마", "apron"], ["가죽", "leather"],
  ["빨간", "red"], ["빨강", "red"], ["붉은", "red"], ["파란", "blue"], ["파랑", "blue"], ["푸른", "blue"], ["초록", "green"], ["녹색", "green"], ["노란", "yellow"], ["노랑", "yellow"],
  ["검은색", "black"], ["검정색", "black"], ["검은", "black"], ["검정", "black"], ["까만", "black"], ["회색", "grey"], ["분홍", "pink"], ["핑크", "pink"], ["보라", "purple"], ["주황", "orange"], ["오렌지", "orange"],
  ["갈색", "brown"], ["남색", "navy"], ["네이비", "navy"], ["하늘색", "light blue"], ["베이지", "cream"], ["금색", "golden"], ["은색", "silver"],
  ["키가 큰", "tall"], ["키 큰", "tall"], ["키가 크", "tall"], ["장신", "tall"], ["키가 작은", "short"], ["키 작은", "short"], ["키가 작", "short"], ["아담한", "short"],
  ["마른", "slim"], ["날씬한", "slim"], ["호리호리한", "slim"], ["통통한", "heavyset"], ["뚱뚱한", "heavyset"], ["근육질", "muscular"], ["건장한", "burly"],
  ["여자", "woman"], ["여성", "woman"], ["남자", "man"], ["남성", "man"], ["눈", "eyes"], ["색", ""],
];
/** Where a Japanese or a Korean clause says there is none of something: the word comes last, so the whole clause is denied. */
const NONE = { ja: /ない|なし|無し|ません/u, ko: /없|않|아니/u };
const ENDING = { ja: /^\p{Script=Hiragana}+/u, ko: /^\p{Script=Hangul}{1,2}(?=$|[^\p{L}])/u };

const LATIN: Record<string, Tongue> = { es: ES, pt: PT, fr: FR, de: DE, id: ID };
/** Words English shares with the others, or is simply made of: they never say a line is in another language. */
const ENGLISH = new Set(
  "a an the and or but with without in on of to for is are was her his their she he they it no not never always very hair skin eyes tall short long beard glasses coat dress jacket shirt jeans suit man woman who that has wears like as at by from black white red blue green brown grey gray pink orange blond blonde bob top hat cap rock pull court hijab afro dreads dreadlocks blazer hoodie shorts sweater pink super beige orange blouse shirt cardigan sweat die".split(" "),
);

type Ready = { words: (readonly [RegExp, string])[]; phrases: (readonly [RegExp, string])[]; its: RegExp };
const compiled = new Map<Tongue, Ready>();
/** A language's lists as patterns, made the first time a line needs them. `its`: any word that says a line is in it. */
function ready(t: Tongue): Ready {
  let c = compiled.get(t);
  if (!c) {
    c = {
      words: t.words.map(([w, e]) => [new RegExp(`^(?:${w})$`), e] as const),
      phrases: (t.phrases ?? []).map(([w, e]) => [new RegExp(`\\b(?:${w})\\b`, "g"), e] as const),
      its: new RegExp(`^(?:${[...t.words.map(([w]) => w), ...(t.stems ?? []).map(([w]) => `${w}(?:e[rsnm]?)?`), ...(t.marks ? [t.marks] : [])].join("|")})$`),
    };
    compiled.set(t, c);
  }
  return c;
}

/** A line in lower case with its accents off, and the two letters that would otherwise turn into another word kept apart. */
const plain = (line: string): string => line.toLowerCase().replace(/ñ/g, "ny").replace(/ß/g, "ss").normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[’‘`´]/g, "'");
const longestFirst = (list: readonly Entry[]): readonly Entry[] => [...list].sort((a, b) => b[0].length - a[0].length);
const JA_SORTED = longestFirst(JA);
const KO_SORTED = longestFirst(KO);

/** A long word as the stems it is made of, when all of it is ("dunkelbraune", "lederjacke"); null otherwise. */
function inParts(word: string, stems: readonly Entry[], from = 0): string[] | null {
  const rest = word.slice(from);
  if (/^(?:e|er|es|en|em|n|s|ig|ige|iger|iges|igen)?$/.test(rest)) return [];
  for (const [stem, english] of stems) {
    if (!rest.startsWith(stem)) continue;
    const more = inParts(word, stems, from + stem.length);
    if (more) return [english, ...more];
  }
  return null;
}

/** One word of a language, in English, or null when its list hasn't got it. */
function wordIn(t: Tongue, word: string): string | null {
  for (const [re, english] of ready(t).words) if (re.test(word)) return english;
  const shorter = t.endings ? word.replace(t.endings, "") : word;
  if (shorter !== word && shorter.length > 2) return wordIn(t, shorter);
  return t.stems ? (inParts(word, t.stems)?.join(" ") ?? null) : null;
}

/** A line of Spanish, Portuguese, French, German or Indonesian, in the reader's English. */
function fromLatin(t: Tongue, line: string): string {
  let text = plain(line).replace(/[-']/g, " ");
  for (const [re, english] of ready(t).phrases) text = text.replace(re, `{${english}}`);
  const out = text.replace(/\{([^}]*)\}|\p{L}+/gu, (word, kept: string | undefined) => kept ?? wordIn(t, word) ?? BLANK);
  // "Azul oscuro", "bleu foncé": the shade of a colour follows it here, and stands before it in English.
  return t.after ? out.replace(/\b(black|brown|blonde|red|grey|white|blue|green|yellow|pink|purple|orange|golden) (dark|light|pale)\b/g, "$2 $1") : out;
}

/**
 * A line of Japanese or Korean, in the reader's English: what the list knows of it, and a blank for each stretch it
 * doesn't. An ending that hangs on a known word (`ending`: kana after a Japanese word, a syllable or two after a Korean
 * one) says nothing and is no blank, so "背が高く" is "tall"; a noun the list hasn't got still is, so "黒い服の女" is no
 * "black woman".
 */
function fromEast(list: readonly Entry[], none: RegExp, ending: RegExp, line: string): string {
  // Composed, never taken apart: a voiced kana or a Hangul syllable in pieces is in no list.
  const text = line.normalize("NFKC").toLowerCase();
  return text
    .split(/(?<=[、。，．,.!?！？])/u)
    .map((clause) => {
      let out = none.test(clause) ? "no " : "";
      let blank = false;
      for (let i = 0; i < clause.length; ) {
        const hit = list.find(([w]) => clause.startsWith(w, i));
        if (hit) {
          out += ` ${hit[1]} `;
          i += hit[0].length;
          blank = false;
          // An ending goes on until the next thing the list knows: "Tシャツとジーンズ" keeps its "and".
          const tail = ending.exec(clause.slice(i))?.[0] ?? "";
          let n = 0;
          while (n < tail.length && !list.some(([w]) => clause.startsWith(w, i + n))) n++;
          i += n;
        } else {
          const ch = clause[i++];
          if (/[\p{L}]/u.test(ch) && !/[a-z]/.test(ch)) {
            if (!blank) out += ` ${BLANK} `;
            blank = true;
          } else {
            out += /[，．！？]/u.test(ch) ? "," : ch;
            blank = false;
          }
        }
      }
      return out;
    })
    .join(" ")
    .replace(/ +/g, " ");
}

/** The last lines read, so that a sheet read twice (for its words, and for who it speaks of) is worked out once. */
const read = new Map<string, { text: string; after: boolean }>();

/**
 * A description as the English the reader of looks knows, and whether its describing words follow their nouns. An
 * English line comes back as it is.
 */
export function inEnglish(line: string): { text: string; after: boolean } {
  const before = read.get(line);
  if (before) return before;
  let out = { text: line, after: false };
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(line)) out = { text: fromEast(JA_SORTED, NONE.ja, ENDING.ja, line), after: false };
  else if (/\p{Script=Hangul}/u.test(line)) out = { text: fromEast(KO_SORTED, NONE.ko, ENDING.ko, line), after: false };
  else {
    const words = plain(line).replace(/[-']/g, " ").match(/\p{L}+/gu) ?? [];
    const english = words.filter((w) => ENGLISH.has(w)).length;
    let best: Tongue | null = null;
    let most = 1;
    for (const t of Object.values(LATIN)) {
      const n = words.filter((w) => !ENGLISH.has(w) && ready(t).its.test(w)).length;
      if (n > most) [best, most] = [t, n];
    }
    if (best && most > english) out = { text: fromLatin(best, line), after: best.after };
  }
  if (read.size > 200) read.clear();
  read.set(line, out);
  return out;
}
