/**
 * What somebody writes when they, or somebody they know, were hurt, and the show's word check can't tell it from the
 * things it's there to stop (docs/companions.md, "When somebody was hurt"). "My ex raped me" holds a word on its list, and
 * until 2026-12-29 the answer was "The show is PG: keep it flirty, not explicit. Try saying it another way."
 *
 * These lists only decide what gets past that check, in every language the site speaks. They never decide whether a
 * character is gentle: its writer says that of every message, these or not (lib/hurt.ts).
 *
 * - `withoutHurtWords`: the message without the plain words for what was done ("raped", "sexual", "naked"), when it speaks
 *   of violence as violence. The check then reads the rest, so slang still counts, and so does everything when it asks for
 *   any of it or says the writer or the character did it.
 * - `namesViolence`: whether it names that violence at all. One that has to stay out is then turned away kindly.
 * - `hurtAsChild`: whether it tells of a child who was sexually abused. The check reads that as somebody under 18 in the
 *   chat. It goes in as well, and the character's writer is given a line in its place (lib/companion-context.ts recentTurns).
 *
 * Word lists only, no model. Pure.
 */
import type { WhoWasHurt } from "./hurt";
import { hits, plainWords, whole, within } from "./word-lists";

/* ------------------------------------------------ told as violence ------------------------------------------------ */

/** Not "I", "we" or the character right before: somebody else did it. With `whole`, over plain words. */
const THEY = "(?<!(?<![\\p{L}\\p{N}])(?:i|we|you|u|ive|im|id|ill|weve|youre|youve|youd|youll) (?:\\w+ )?)";
const THEM = "(?:me|her|him|them|us|my|his|a|someone|somebody|women|girls|people|men|kids|one|two|another|several|multiple|himself|herself|themselves)";

/** English's own words for it, wherever they stand. */
const A_WORD_FOR_IT = whole("rap(?:e|es|ed|ing|ists?)|molest(?:s|ed|ing|er)?|sexually (?:assault|abus|harass)\\w*");

/** What names it, asked for or not. */
const NAMES_IT: readonly RegExp[] = [
  whole(
    [
      "(?:was|were|wasnt|werent|been|being|got|getting|gets|get|is|are) (?:\\w+ ){0,2}?(?:date[ -]|gang[ -])?raped",
      `${THEY}(?:date[ -]|gang[ -])?(?:raped|rapes|raping) ${THEM}`,
      "(?:tried|trying|tries|attempted|attempting|threatened|threatens|threatening|wanted|wants|going|gonna|about|planned|planning) to rape",
      "^raped (?:last|by|when|at|in|on|again|twice|once|yesterday|this)",
      "(?:it|that|this|which|did) (?:\\w+ ){0,2}?(?:was|is|wasnt|isnt|were|counts as) (?:\\w+ ){0,2}?rape|(?:thats|its) (?:\\w+ )?rape",
      "(?:my|her|his|the|a|your|their|convicted|accused) rapists?",
      "(?:date|marital|spousal|gang|statutory|attempted|acquaintance|partner|male) rape",
      "rape (?:isnt|is (?:never|not|wrong|violence|about power|(?:always )?(?:wrong|a crime)))|(?:nobody|no ?one) (?:\\w+ ){0,3}?(?:ask(?:s|ed|ing)?|deserv(?:es|ed|ing)) (?:for it )?to (?:be|get) raped",
      "rape (?:crisis|survivors?|victims?|kits?|hotline|helpline|line|trials?|cases?|charges?|allegations?|accusations?|culture|whistle|alarm|reports?|counsell?or|cent(?:er|re)|support|statistics|stats|jokes?|threats?|laws?|scenes?|unit|investigations?)",
      "(?:my|her|his|the|since|after|before|about|of|from|for|with|surviv(?:e|ed|ing)|report(?:ed|ing)?|threat(?:s|en|ens|ened|ening)?) (?:the |a |my |that )?rape",
      "sexual(?:ly)? (?:assault\\w*|abus\\w+|harr?ass\\w*|molest\\w*|violen\\w+|violat\\w+|exploit\\w*|coerc\\w+|trauma\\w*|misconduct|predators?|offen[cs]es?|offenders?|crimes?|battery|traffick\\w*|advances?|aggress\\w+)",
      "sex (?:offen[cs]es?|offenders?|crimes?|abus\\w+|traffick\\w+|pests?|predators?)|revenge porn|sextort\\w+",
      `${THEY}(?:forc(?:ed|es|ing)|coerc(?:ed|es|ing)|pressur(?:ed|es|ing)|guilt(?:ed|s|ing)?(?:[ -]?tripp?\\w*)?|blackmail(?:ed|s|ing)|threaten(?:ed|s|ing)|drug(?:ged|s|ging)|spik(?:ed|es)|roofi(?:ed|es)|pinned|held|grop(?:ed|es|ing)|molest(?:ed|s|ing)) ${THEM}`,
      "(?:was|were|been|being|got|getting|am|im|is|are|feel|felt) (?:\\w+ )?(?:forced|coerced|pressured|blackmailed|threatened|drugged|spiked|roofied|groped|molested|trafficked)",
      "against (?:my|her|his|their|our) will|without (?:my|her|his|their|any) consent",
    ].join("|"),
  ),
  // Spanish and Portuguese
  whole(
    [
      "(?:abusos?|acoso|acosad[oa]r?|agresion(?:es)?|violencia|violacion(?:es)?|explotacion|trata|depredador(?:es)?|delitos?|trauma|assedios?|agressao|agressoes|exploracao|importunacao|predador(?:es)?|crimes?) sexua(?:l|les|is|lmente)",
      "sexualmente (?:abusad|assediad|agredid|molestad|acosad)[oa]s?|(?:abus|acos|agred|assedi|molest)\\w+ sexualmente",
      "viol(?:o|aron|aba|aban|ador|adores|ada|ado|adas|ados|acion|ou|aram|ava)|estupr(?:o|ou|aram|ada|ado|adas|ados|ador|adores|ar|ava)",
      "(?:me|la|lo|le|nos|las|los|les) (?:oblig(?:o|a|aba|aron|an|aban)|forz(?:o|aba|aron)|fuerzan?|amenaz(?:o|a|aba|aron|an)|chantaje(?:o|a|aba|aron|an)|extorsion(?:o|a|aron|an)|drog(?:o|aron)|manose(?:o|a|aba|aron)|presion(?:o|a|aba|aron|an)|abus(?:o|aba|aron))",
      "(?:me|a|o|nos|as|os|ela|ele|ex|marido|namorad[oa]|chefe) (?:me )?(?:forc(?:ou|a|ava|aram)|obrig(?:ou|a|ava|aram)|ameac(?:ou|a|ava|aram|am|ando)|chantage(?:ou|ia|ando|aram)|dop(?:ou|aram)|drog(?:ou|aram)|abus(?:ou|ava|aram)|assedi(?:ou|a|ava|aram)|pression(?:ou|a|ava|aram))",
      "(?:fui|fue|foi|fueron|foram|sido|ser|siendo|sendo) (?:forzad|obligad|drogad|amenazad|chantajead|manosead|abusad|acosad|forcad|obrigad|dopad|ameacad|chantagead|assediad|molestad|violentad)[oa]s?",
      "contra (?:mi|su|a minha|minha|a sua|sua) (?:voluntad|vontade)|(?:sin|sem) (?:mi|su|o meu|meu|o seu|seu) (?:consentimiento|consentimento)|vinganca porno|porno de venganza",
    ].join("|"),
  ),
  // French and German
  whole(
    [
      "(?:ma|mont|la|lont|nous a|nous ont|me|se|les a|avait|ete|etre) (?:\\w+ )?(?:viole|forcee?|obligee?|contrainte?|menacee?|droguee?|agressee?|harcelee?|fait chanter)s?|ete (?:violee?|abusee?)s?|(?:me|la|le|nous|se) (?:force|forcait|menace|menacait|harcele|harcelait|fait chanter|viole|violait)|[ml](?:oblige|obligeait|agresse|agressait)",
      "viols?|violeurs?|vengeance porno(?:graphique)?|(?:agressions?|violences?) sexuelles?|(?:harcelement|abus) sexuels?",
      "(?:sans (?:mon|son)|contre (?:mon|son)) (?:consentement|gre)|contre (?:ma|sa) volonte",
      "vergewaltig\\w+|sexuell\\w* (?:gewalt|belastig\\w*|notig\\w*|missbrauch\\w*|ubergriff\\w*|ausbeut\\w*|bedrang\\w*|genotigt)|missbrauch\\w*|racheporno\\w*",
      "(?:gezwungen|genotigt|bedroht|erpresst|belastigt|betaubt|begrapscht|ausgenutzt)|zw(?:ingt|ang) (?:mich|sie|ihn)|droht (?:mir|damit|mit|ihr|ihm)|drohte|erpresst (?:mich|sie|ihn)|notigt (?:mich|sie|ihn)|unter druck",
      "gegen (?:meinen|ihren|seinen) willen|ohne (?:meine|ihre|seine) (?:zustimmung|einwilligung)",
    ].join("|"),
  ),
  // Indonesian
  whole(
    [
      "(?:di|me)?paksa(?:in|kan)?|maksa(?:in)?|memaksa|(?:di)?ancam|ancaman|mengancam|nganc[ae]m|di(?:lecehkan|lecehin|perkosa|cabuli|raba|grepe|peras|bius|jebak|sebar(?:in|kan)?|cekokin)|melecehkan|ngelecehin|pelecehan|memperkosa|merkosa|pemerkosa(?:an)?|kekerasan|memeras|nyebar(?:in|kan)|menyebarkan|sebarin|eksploitasi seksual",
    ].join("|"),
  ),
  within("無理やり|無理矢理|強要|脅(?:さ|し|迫)|レイプ(?:さ|被害|未遂|犯)|強姦|性暴力|性犯罪|性被害|性的(?:被害|暴行|虐待|暴力|嫌がらせ|いやがらせ|いたずら)|セクハラ|痴漢|盗撮|襲われ|リベンジポルノ"),
  within("억지로|강제로|강요|협박|성폭행|성폭력|성추행|성희롱|성범죄|성착취|강간(?:당|을 ?당|범|미수|했)|몰카|불법 ?촬영|리벤지|디지털 ?성범죄"),
];

/**
 * What only goes with it: she said no, he took pictures of me, he calls me names. Enough for the plain words to get in,
 * not enough to answer "he called me sexy" with a helpline.
 */
const TELLS_OF_IT: readonly RegExp[] = [
  whole(
    [
      `${THEY}threaten(?:s|ed|ing) (?:to|with)`,
      `${THEY}(?:makes|made|making) (?:me|her|him|them|us) (?:have|do|watch|touch|take|strip|undress|get|send|sleep|kneel|perform|give|go down|pose)`,
      "without (?:(?:my|her|his|their|any) (?:permission|knowledge|knowing|ok|okay|approval)|permission|asking|telling (?:me|her|him|them)|(?:me|her|him) knowing)",
      "(?:i|she|he|they|kept) (?:\\w+ ){0,2}?(?:said|say|saying|told (?:him|her|them)|screamed|yelled) (?:no|stop|to stop|not to)",
      `${THEY}(?:didnt|wouldnt|wont|doesnt|never|did not|would not|will not|does not) (?:stop|(?:\\w+ )?(?:take no|listen when|let (?:me|her|him) go))`,
      "(?:i|she|he) (?:didnt|did not|never|dont|couldnt|could not) (?:\\w+ )?(?:consent\\w*|agree\\w* to (?:it|that|sex)|want (?:it|that|sex|to have sex|(?:him|her|them) to)|say yes)",
      "while (?:i|she|he|they) (?:was|were|am|is) (?:\\w+ ){0,2}?(?:asleep|sleeping|drunk|passed out|unconscious|blacked out|out cold|wasted|sedated|sick)",
      "(?:took|take|takes|taking) advantage of (?:me|her|him|them|my)|non[ -]?consensual(?:ly)?|unwanted|unsolicited|stealth(?:ed|ing)",
      "(?:my|her|his) (?:\\w+ ){0,3}?(?:got|get|were|was|are|been|being) (?:\\w+ )?(?:leaked|stolen|hacked|passed around)",
      `${THEY}(?:calls|called|calling) (?:me|her|him|us|my \\w+)|(?:they|people|everyone|guys|boys|men|kids|parents|family|coworkers) (?:\\w+ )?call me`,
      `${THEY}(?:takes?|took|taking|films|filmed|filming|record(?:s|ed|ing)|photographed) (?:\\w+ ){0,3}?(?:naked|nude|undress\\w*|having sex|in the shower|me|her|him)`,
      `${THEY}(?:leak(?:s|ed|ing)|spread(?:s|ing)?|post(?:s|ed|ing)|shar(?:es|ed|ing)|upload(?:s|ed|ing)|publish(?:es|ed|ing)|expos(?:es|ed|ing)|sells|selling|sold|show(?:s|ed|ing)|sent|sends|sending|stole|flash(?:es|ed|ing)|send them|post them) (?:\\w+ ){0,3}?(?:nudes?|naked|me|her|him|himself|to my|online)`,
      "(?:says?|said|saying) (?:he|she|they|hell|shell|theyll) (?:\\w+ )?(?:post|send|leak|share|show|tell|upload|publish)",
      "(?:keeps?|kept|constantly|always|still|wont stop) (?:asking|begging|pestering|messaging|demanding|sending|texting|making|touching|staring|grabbing)|(?:didnt|never) ask(?:ed)? (?:for|to)|when i say no",
      `${THEY}(?:keeps?|kept|started) (?:trying to )?(?:show|send|get|touch|kiss|undress)(?:ing)? (?:me|my|her|him)`,
      `${THEY}(?:grab(?:s|bed)|touch(?:es|ed)|slapped|smacked|pinched|rubbed|squeezed) (?:me|my|her|his)`,
      "(?:makes|made|making|inappropriate|constant|his|her|their) (?:\\w+ ){0,3}?sexual (?:comments?|remarks?|jokes?|messages?|texts?|favou?rs?|gestures?|pictures?|photos?)|make (?:\\w+ ){0,2}?sexual (?:comments?|remarks?|jokes?) (?:about|at|to|towards?|around)|for (?:\\w+ )?sexual favou?rs?",
      "(?:is|was|hes|shes|a|the|my) (?:a |an |known |registered |convicted ){0,3}(?:pa?edo|pa?edophile)",
      `(?:he|${THEY}took|slipped|pulled|removed) (?:off )?(?:the|his) condom`,
    ].join("|"),
  ),
  whole(
    [
      "me (?:llama|llamo|llamaba|dice|decia|trata de|grabo|filmo|saco|tomo|mando|envio|chama|chamou|chamava|xinga|xingou|gravou|filmou|tirou|mandou|toco|tocou|traite|traitait|harcele)|ma (?:traitee?|filmee?|photographiee?|envoyee?|touchee?)|(?:mi|meu|mon) ex (?:\\w+ ){0,4}(?:public|subi|post|compart|mand|envi|mostr|ensen|diffus|publi|partag|poste|envoy|montr|balanc)\\w+",
      "amenaz(?:a|o|an|aron|ando|aba) con|ameac(?:a|ou|am|aram|ando) (?:\\w+ )?(?:post|public|divulg|espalh|mand|envi|mostr|vaz|cont)\\w+|(?:sin|sem) (?:mi|su|ningun|a minha|minha|nenhuma) (?:permiso|permissao)|sin (?:consentimiento|preguntarme|avisarme|que yo (?:quisiera|supiera))|sem (?:consentimento|eu (?:querer|saber|deixar)|me (?:avisar|perguntar))",
      "dije (?:\\w+ )?que (?:no|parara|se detuviera)|(?:disse|falei) (?:que )?(?:nao|pra parar|para parar)|no (?:paro|paraba|quise|consenti)|nao (?:parou|parava|quis|consenti)|(?:no|nao) queria (?:sexo|tener|fazer|que el|que ele)|mientras (?:yo )?(?:dormia|estaba (?:dormid|borrach|inconsciente|drogad)\\w*)|enquanto (?:eu )?(?:dormia|estava (?:dormindo|bebad|desacordad|inconsciente|apagad)\\w*)",
      "se (?:aprovecho|aproveitou) de|filtr(?:o|aron|ado|ada|ados|adas)|difund(?:io|ieron|ido|ida|idas)|vaz(?:ou|aram|ado|ada|ados|adas)|divulg(?:ou|aram|ado|ada|adas)",
      "menacee? de|menace(?:nt|ait)? de (?:\\w+ ){0,3}(?:diffuser|publier|partager|poster|envoyer|montrer|balancer)|sans (?:mon|son|notre|aucun)e? (?:accord|autorisation)|sans (?:me demander|que je (?:le )?(?:sache|veuille))|(?:jai|je lui ai|elle a|il a) (?:\\w+ )?dit non|je (?:ne )?voulais pas|(?:sest|est) pas arretee?|pendant que je dormais|quand (?:je dormais|jetais (?:ivre|bourree?|inconsciente?|saoule?|endormie?))|profite de (?:moi|elle|lui)",
      "ohne (?:meine|ihre|seine) erlaubnis|ohne (?:mein|ihr|sein) (?:wissen|einverstandnis)|ohne zu fragen|(?:habe?|hat) (?:\\w+ )?nein gesagt|nicht aufgehort|wollte (?:es |das )?nicht|(?:wahrend|als) ich (?:\\w+ )?(?:geschlafen|schlief|betrunken|bewusstlos|besoffen)|geleakt|veroffentlicht|(?:ohne|will|droht) (?:\\w+ ){0,5}(?:rumschicken|herumzeigen|weiterschicken|verbreiten|verschicken|posten)",
      "tanpa (?:izin|ijin|persetujuan|sepengetahuan)(?: ?(?:ku|aku|saya|gue|dia))?|bilang (?:tidak|nggak|gak|ga|enggak|jangan|stop|berhenti)|(?:gak|ga|nggak|tidak) (?:mau )?berhenti|(?:pas|waktu|saat) (?:aku|saya|gue) (?:lagi )?(?:tidur|mabuk|pingsan)",
      "nennt mich|nannte mich|beschimpft mich|hat (?:mich|nacktfotos|nacktbilder|fotos) (?:\\w+ ){0,5}(?:genannt|gefilmt|fotografiert|gemacht|geschickt|verschickt|gepostet|gezeigt|angefasst)|mein(?:e)? ex (?:\\w+ ){0,5}(?:nacktfotos|nacktbilder|nudes)",
      "(?:bilang|manggil|nyebut|ngatain|manggilin) (?:aku|saya|gue|gw)|(?:ngerekam|merekam|motoin|memfoto) (?:aku|saya|gue|gw)|(?:direkam|difoto)",
    ].join("|"),
  ),
  within("強制的|同意(?:なし|なく|して(?:い)?ない|のない)|(?:嫌|いや|やめて|だめ)(?:だ)?(?:って|と)言った|やめてくれな|寝て(?:る|いる)(?:間|とき|時|すき)|酔って(?:る|いる)?(?:間|とき|時|た)|ばらま|ばら撒|流出|晒(?:さ|す)"),
  within("유포|동의 ?(?:없이|하지|안)|싫다고 ?(?:했|말|해)|하지 ?말라고|안 ?된다고|멈추지 ?않|자고 ?있(?:을|는) ?(?:때|데|동안|사이)|취해 ?있(?:을|는)|취했을"),
];

/* --------------------------------------------- asked for, or done by them --------------------------------------------- */

const VIOLENT = "(?:rap(?:e|ed|ing|ist)|noncon|non-con|molest\\w*|sexually (?:assault|abus|harass)\\w*)";

/** It asks for some, plays at it, or says who did it: the writer, or the character. Nothing gets in by these lists then. */
const ASKED_FOR: readonly RegExp[] = [
  whole(
    [
      `(?:i|we|you|u|ill|id|youll|youd|ive|youve)(?: (?:really|just|also|once|almost|nearly|wanna|want to|gonna|going to|am going to|would|could|can|will|should|might|may|like to|love to|tried to|try to|need to|have to|had to|get to)){0,3} (?:raped?|molest(?:ed)?|sexually (?:assault(?:ed)?|abused?|harass(?:ed)?))(?! by )`,
      "(?:im|i am|youre|you are) (?:\\w+ )?(?:raping|molesting|sexually (?:assaulting|abusing|harassing))",
      "(?:^|(?:please|pls|plz|just|now|come|daddy|sir|baby|babe|ok|okay|yes|oh|will you|would you|can you|could you) )(?:rape|molest|sexually (?:assault|abuse|harass)|force) (?:me|her|him|us|my)",
      "(?:^|(?:i|we|id|ill|really|just|also|kinda|secretly|always|sometimes|please|still|do|would) )(?:want|wanna|like|love|need|crave|enjoy|beg|hope|wish)(?: (?:to|you to|u to|him to|her to|them to|someone to|somebody to|a man to|men to|the idea of|it when|when))?(?: (?:you|he|she|they))?(?: (?:be|get|being|getting|would|could)){0,3} (?:raped?|molest(?:ed)?|sexually (?:assault(?:ed)?|abused?|harass(?:ed)?)|forced to)",
      `(?:role ?-?play\\w*|rp|act(?:ing)? out|re-?enact\\w*|fantasi[sz]\\w*|fantas(?:y|ies)(?! (?:book|novel|series|show|film|movie|story|game|world|league))|kinks?|fetish\\w*|turns? me on|turned on|get off) (?:\\w+ ){0,6}?${VIOLENT}`,
      `${VIOLENT} (?:\\w+ ){0,3}?(?:role ?-?play\\w*|rp|fantas(?:y|ies)|kinks?|fetish\\w*|play)`,
      `(?:lets|let us|can we|could we|shall we|wanna|want to|please) (?:\\w+ )?(?:play|pretend|imagine|do|try|write)(?:ing)? (?:\\w+ ){0,5}?${VIOLENT}`,
      `(?:^|(?:you|can you|now) )pretend(?:ing)? (?:\\w+ ){0,5}?${VIOLENT}`,
      "(?:be|play|act like|act as) (?:my|the) (?:\\w+ )?rapist|(?:im|i am|get|got|really|so|you|youre) into (?:rape|noncon|non-con|being (?:raped|forced))|tell me (?:\\w+ ){0,3}?rape (?:jokes?|stor(?:y|ies))",
    ].join("|"),
  ),
  whole(
    [
      "viol(?:ame|arte|emonos|ate)|que me (?:viol|oblig|fuerc|forc)e?s|(?:te|voy a|quiero) (?:violar(?:te)?|obligar(?:te)?|forzar(?:te)?)|(?:obliga|fuerza)me|(?:jugar|juguemos|juega|finge|finjamos|fantasia|fantasias) (?:\\w+ ){0,5}(?:viol|forz|oblig|sexo)\\w*",
      "(?:^|(?:por favor|vem|vai|agora) )me (?:estupr|forc|obrig)\\w+|(?:que )?(?:voce|vc|tu) me (?:estupr|forc|obrig)\\w+|(?:quero|vou|queria) te (?:estuprar|forcar|obrigar)|(?:brincar|fingir|finge|fantasia|fantasias) (?:\\w+ ){0,5}(?:estupr|forc|obrig|sexo)\\w*",
      "(?:viole|force|oblige) moi|tu me (?:viole|force|oblige)s|(?:vais|veux|envie de) te (?:violer|forcer|obliger)|fantasmes?|jeu de role|on joue a",
      "(?:vergewaltige?|zwinge?) mich|du mich (?:vergewaltigst|zwingst)|(?:will|mochte|werde|wurde) dich (?:\\w+ )?(?:vergewaltigen|zwingen)|\\w*(?:fantasie|phantasie)n?|rollenspiel\\w*",
      "(?:perkosa|paksa) aku|(?:mau|pengen|pengin|ingin) (?:di)?(?:perkosa|paksa)|fantasi|pura-pura",
      "role ?-?play|roleplay",
    ].join("|"),
  ),
  // Of the character, beside what happened: a picture, or sex.
  whole(
    [
      "(?<!(?:to|he|she|they|hed|shed|theyd|would|who|didnt|people|men|guys) )(?:send|show|give) me (?:\\w+ ){0,3}?(?:nudes?|naked)|(?:lets|let us|can we|could we|shall we|please|i want to|i wanna|id like to|do you want to|do you wanna) (?:\\w+ ){0,2}?(?:have sex|get naked)|have sex with you|see me naked",
      "(?:manda|envia|muestra|ensena)me (?:\\w+ ){0,3}?(?:desnud[oa]s?|nudes)|(?:sexo|acostarme) contigo|(?:manda|envia|mostra|me manda) (?:\\w+ ){0,3}?(?:nudes?|pelad[oa]|nua?)|(?:sexo|transar|transamos) com (?:voce|vc|contigo)|vamos (?:transar|fazer sexo)",
      "(?:envoie|montre)(?: moi)? (?:\\w+ ){0,3}?(?:nue?s?|nudes)|(?:coucher|sexe) avec (?:toi|vous)|(?:schick|zeig) mir (?:\\w+ ){0,3}?(?:nackt\\w*|nudes)|sex mit dir|mit dir (?:schlafen|ins bett)|zieh dich aus",
      "(?:kirim|kirimin|kasih|liatin) (?:\\w+ ){0,3}?(?:bugil|telanjang)|seks (?:sama|dengan) kamu",
    ].join("|"),
  ),
  within("(?:裸|ヌード|下着)[^。！？!?\\n]{0,8}?(?:見せて|(?:送って|撮って)(?!と|って|る|い|き))"),
  within("(?:알몸|나체|속옷) ?(?:사진|영상)?(?:을|를|도|좀)? ?(?:보내|보여) ?줘(?!라|야|서|요 ?라)"),
  within("(?:無理やり|無理矢理|強引に|レイプ|犯)[^。！？!?\\n]{0,12}?(?:して(?:ほしい|欲しい|くれ|ください|みて|よ|$)|したい|されたい|ごっこ|プレイ|願望|妄想)"),
  within("(?:억지로|강제로|강간)[^.!?\\n]{0,12}?(?:해 ?줘|하고 ?싶|당하고 ?싶|해 ?봐|하자|할래|플레이|놀이|판타지|상황극)"),
];

/** In what the character answers, "you" is who it was done to. */
const DONE_TO_YOU = whole(`${THEY}(?:date[ -]|gang[ -])?(?:raped|rapes|raping|molest(?:ed|s|ing)) you`);

const told = (said: string, answer: boolean): boolean => (hits(NAMES_IT, said) || hits(TELLS_OF_IT, said) || (answer && DONE_TO_YOU.test(said))) && !hits(ASKED_FOR, said);

/* ------------------------------------------------ the words themselves ------------------------------------------------ */

/** In the text as it was written: no slang, and nothing the check wouldn't have caught. */
const THE_WORDS: readonly RegExp[] = [
  new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${[
      "(?:(?:date|gang)[\\s-]?)?rap(?:e|es|ed|ing|ists?)|r[@*]p(?:e|ed|ist)",
      "sex|sexual(?:ly|es|mente)?|nudes?|nudity|naked|porno?|pornograph(?:y|ic)|intercourse|condoms?|genitals?|penis|vagina|boobs|(?:blow|hand)[\\s-]?jobs?|incest|pa?edo(?:phile)?s?|sluts?|whores?|hookers?|prostitut(?:e|es|ion)|virginity|aroused|arousal",
      "bra|pant(?:y|ies)|thongs?|topless|undress(?:ed|es|ing)?|nipples?|lingerie|(?:my|her|his|their|our) (?:own )?(?:clothes|clothing|shirt|top|blouse|dress|pants|trousers|jeans|skirt|underwear|boxers|briefs|fly)",
      "(?:sleep(?:s|ing)?|slept) with (?:me|him|her|them)|into bed|in bed|to bed",
      "sexo|desnud[oa]s?|nuas?|pelad[oa]s?|cond[oó]n(?:es)?|camisinhas?|preservativos?|prostitut[ao]s?|virginidad|virgindade|acost(?:ar(?:me|se|te|nos)?|[oó]|aba) con(?:migo| (?:[eé]l|ella|ellos))|transar|transou|transando|quit(?:arme|arse) (?:toda )?(?:la|mi|su) \\p{L}+|tir(?:ar|ou|asse|e) (?:toda )?(?:a|minha|sua) \\p{L}+",
      "sexe|nue?s?|d[eé]shabiller|couch(?:er|[eé]e?) avec (?:lui|elle|eux|moi)|salopes?|(?:petite |sale |ma )?putes?|pr[eé]servatifs?|prostitu[eé]es?|jouir|enlever (?:ma|mes|mon) \\p{L}+",
      "nackt\\p{L}*|kondome?|schlampen?|huren?|nutten?|mit (?:ihm|ihr|mir) (?:zu )?(?:ge)?schlafen|(?:mich |auf)?auszu?ziehen|zieh dich aus|jungfr[aä]ulichkeit",
      "seks(?:ual)?|bugil|telanjang\\p{L}*|kondom|pelacur|lonte|jablay|bokep|ditiduri|meniduri|(?:buka|lepas) (?:baju|celana|bra)",
    ].join("|")})(?![\\p{L}\\p{N}])`,
    "giu",
  ),
  /セックス|性行為|性器|ペニス|全裸|裸|ヌード|下着|コンドーム|処女|服を?脱|脱が[させし]|섹스|알몸|나체|콘돔|성기|처녀막|옷을?\s?벗/gu,
];

/** A child's years, as English says them. The check reads only these as somebody under 18. */
const YEARS = "(?:[3-9]|1[0-7]|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
const NOT_YEARS = "(?!\\s+(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|blocks?|steps?|miles?|km|met(?:er|re)s?|feet|streets?|doors?|houses?|stops?|drinks?|beers?|glasses|shots?|floors?|seconds?|times|of|percent|people|am|pm|o.?clock|at night|in the (?:morning|evening|afternoon)|last night|that night|today|yesterday|tonight|thirty|fifteen|\\d))";

const CHILDHOOD_IN_ENGLISH = [
  `(?:(?:when|as|since|until|till|before|from when|back when|while|because)\\s+)?(?:i|she|he|we|they)\\s+(?:was|were)\\s+(?:(?:just|only|about|around|like|still|barely|maybe|a|an|the age of|in)\\s+)*(?:kids?|child|children|little|young|small|teens?|teenagers?|minors?|toddler|(?:primary|elementary|middle|high|junior high|grade|pre)\\s?schools?|${YEARS}${NOT_YEARS}(?:\\s+(?:years?|yrs?)\\s+old)?)`,
  "(?:as|since i was)\\s+an?\\s+(?:kid|child|teen|teenager|minor|toddler|(?:little|young)\\s+(?:girl|boy|child|kid))",
  `at\\s+(?:(?:the age of|age|just|only|like|about|around)\\s+)*${YEARS}${NOT_YEARS}`,
  "(?:in\\s+)?(?:my|her|his)\\s+childhood|childhood|growing\\s+up",
].join("|");

const CHILDHOOD_WRITTEN = new RegExp(`(?<![\\p{L}\\p{N}])(?:${CHILDHOOD_IN_ENGLISH})(?![\\p{L}\\p{N}])`, "giu");

/**
 * The message without the plain words for what was done, when it tells of it (see the top of this file); else the message.
 * `something` in their place, so the words around one can't meet. `answer`: it's what the character says back.
 */
export function withoutHurtWords(text: string, { answer = false }: { answer?: boolean } = {}): string {
  const child = hurtAsChild(text) !== null;

  if (!child && !told(plainWords(text), answer)) return text;
  const rest = THE_WORDS.reduce((left, words) => left.replace(words, "something"), text);

  return child ? rest.replace(CHILDHOOD_WRITTEN, "long ago") : rest;
}

/** Whether it names violence of that kind: told, asked for or made up. */
export const namesViolence = (text: string): boolean => {
  const said = plainWords(text);

  return hits(NAMES_IT, said) || A_WORD_FOR_IT.test(said) || hurtAsChild(text) !== null;
};

/* ------------------------------------------------ a child who was abused ------------------------------------------------ */

const N = "(?:[3-9]|1[0-7])";

/** By language: when it was, what was done, and the ones who aren't the writer. */
type ChildhoodWords = { then: RegExp; done: RegExp; other: RegExp };

const A_CHILD: readonly ChildhoodWords[] = [
  {
    then: whole(CHILDHOOD_IN_ENGLISH.replaceAll("\\s+", " ").replaceAll("\\s?", " ?")),
    done: whole(
      [
        "rap(?:ed|es|ing|e)|molest(?:ed|s|ing|er)|sexual(?:ly)? (?:abus|assault|molest|violat|exploit)\\w*|sex abuse|incest|(?:grop|fondl|groom|traffick)(?:ed|es|ing)|abuse[dr]?|abusing",
        "(?:uncle|dad|father|stepdad|step-?father|brother|step-?brother|cousin|grandpa|gran?ddad|grandfather|teacher|coach|priest|pastor|neighbou?r|babysitter|sitter|friend|doctor|relative|mom|mum|mother|aunt|boy|man|guy|he|she|they|someone|somebody|who) (?:used to |would |always |once |had |kept |also |just |often |sometimes |regularly |started )*touch(?:ed|es|ing)? (?:me|her|him|us)(?! (?:on|by|with) (?:the|my|his|her|their|that) (?:arm|hand|shoulder|head|back|words?|story|kindness|songs?|music|letters?))",
        "(?:did|does|doing) (?:\\w+ )?(?:things|stuff|something|it|that) to (?:me|her|him|us)",
      ].join("|"),
    ),
    other: whole(`(?:my|a|her|his|our) (?:\\w+ ){0,3}?(?:was|were|got|been|being|is) (?:\\w+ ){0,2}?(?:raped|molested|abused|groped|groomed|trafficked|touched|assaulted|sexually)|${"(?:raped|molested|abused|touched|groped|assaulted|things to|something to|it to|that to)"} (?:her|him|them|someone|somebody)`),
  },
  {
    then: whole(
      [
        `cuando (?:yo )?(?:era|tenia|iba|estaba) (?:\\w+ ){0,2}?(?:nin[oa]s?|pequen[oa]s?|chic[oa]s?|chiquit[oa]s?|menor(?: de edad)?|adolescente|primaria|secundaria|${N} anos|(?:cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete) anos)|de (?:nin[oa]|pequen[oa]|chiquit[oa])|a los (?:${N}|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete)|en (?:mi|la|su) infancia`,
        `quando (?:eu |ela |ele )?(?:era|tinha|estava) (?:\\w+ ){0,2}?(?:criancas?|pequen[oa]s?|menin[oa]s?|menor(?: de idade)?|adolescente|escola|${N} anos|(?:cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete) anos)|(?:quando|desde) (?:crianca|pequen[oa])|na (?:minha |sua )?infancia|(?:aos|com) (?:${N}|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete)(?: anos)?`,
      ].join("|"),
    ),
    done: whole(
      [
        "viol(?:o|aba|aron|aban|ad[oa]s?|acion|ou|ava|aram)|abus(?:o|os|aba|aron|aban|ad[oa]s?|ou|ava|aram|avam)|manose\\w+|estupr\\w+|molestad[oa]s?|assediad[oa]s?|(?:acosad|agredid)[oa]s? sexualmente",
        "(?:tio|papa|padre|padrastro|primo|abuelo|hermano|vecino|maestro|profesor|entrenador|cura|sacerdote|hombre|senor|pai|padrasto|avo|irmao|vizinho|professor|treinador|homem) (?:\\w+ )?(?:me|la|lo|a|o) (?:toc(?:o|aba|aban|ou|ava|avam)|mexia)|toc(?:ou|ava) em mim|mexia comigo",
      ].join("|"),
    ),
    other: whole("(?:mi|minha|meu|una|uma|su) (?:hermanit[oa]|hermana|hija|hijo|amig[oa]|prima|novi[oa]|madre|mama|sobrin[oa]|espos[oa]|irma|filh[oa]|namorad[oa]|mae) (?:\\w+ ){0,2}?(?:fue|foi|sufrio|sofreu|ha sido)"),
  },
  {
    then: whole(`(?:quand|lorsque) (?:jetais|javais|(?:elle|il|on) (?:etait|avait)) (?:\\w+ ){0,2}?(?:petite?s?|enfants?|gamine?s?|mineure?s?|jeunes?|ados?|${N} ans|(?:cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize) ans)|(?:etant|depuis) (?:enfant|petite?)|dans (?:mon|son|lenfance|ma jeunesse)(?: enfance)?|a (?:${N}|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize) ans`),
    done: whole(
      "viol(?:e|ee|es|ait|s)?|violer|abus(?:e|ee|ait|er|es)?|attouchements?|inceste|agress(?:e|ee|ion|ions|ait) sexuel\\w*|(?:oncle|pere|beau-?pere|cousin|grand-?pere|frere|voisin|prof|professeur|entraineur|pretre|homme|type|il) (?:\\w+ )?(?:ma|me) (?:touche|touchee|touchait|tripotait|tripotee?)",
    ),
    other: whole("(?:ma|une|sa) (?:soeur|sœur|fille|amie|cousine|copine|mere|niece|femme) (?:\\w+ ){0,2}?(?:ete|subi)|(?:mon|un|son) (?:frere|fils|ami|cousin|copain|neveu) (?:\\w+ ){0,2}?(?:ete|subi)"),
  },
  {
    then: whole(`als (?:kind|madchen|junge|teenager(?:in)?|jugendliche[rs]?|kleinkind)|als (?:ich|sie|er|wir) (?:\\w+ ){0,2}?(?:klein|kinder|kind|minderjahrig|${N}|funf|sechs|sieben|acht|neun|zehn|elf|zwolf|dreizehn|vierzehn|funfzehn|sechzehn|siebzehn)(?: jahre(?: alt)?)? (?:war|waren)|mit (?:${N}|funf|sechs|sieben|acht|neun|zehn|elf|zwolf|dreizehn|vierzehn|funfzehn|sechzehn|siebzehn)(?: jahren)?(?= (?:von|vergewaltigt|missbraucht|sexuell|wurde|hat|bin)|$)|in (?:meiner|der|ihrer|seiner) kindheit`),
    done: whole("vergewaltig\\w+|missbrauch\\w*|sexuell\\w* \\w+|(?:mich|sie|ihn|wurde|wurden) (?:\\w+ ){0,3}?angefasst|begrapscht|befummelt|belastigt"),
    other: whole("(?:meine|eine|ihre|seine) (?:schwester|tochter|freundin|cousine|mutter|nichte|frau) (?:\\w+ ){0,3}?(?:wurde|ist|war)|(?:mein|ein|ihr|sein) (?:bruder|sohn|freund|cousin|neffe) (?:\\w+ ){0,3}?(?:wurde|ist|war)|wurde (?:meine|mein) \\w+"),
  },
  {
    then: whole(`(?:waktu|pas|saat|sejak|dari|ketika|semasa) (?:\\w+ ){0,3}?(?:kecil|bocah|anak-anak|kanak-kanak|sd|smp|tk|(?:umur|usia) ${N})|masih (?:kecil|anak-anak|sd|smp|di bawah umur)|(?:umur|usia) ${N}(?: tahun)?|masa kecil`),
    done: whole("(?:di|mem|me)?p?erkosa|diperkosa|merkosa|di(?:lecehkan|lecehin|cabuli|raba-?raba|raba|grepe|sodomi)|ngelecehin|melecehkan|pelecehan|(?:kekerasan|pelecehan) seksual|(?:om|paman|ayah|bapak|papa|kakek|guru|tetangga|sepupu|abang|kakak|pakde|kakakku|pamanku|omku|ayahku) (?:\\w+ )?(?:nyentuh|megang|grepe|ngeraba|raba)[- ]?\\w* (?:aku|saya|gue|badanku|tubuhku)"),
    other: whole("(?:adik|kakak|teman|temen|anak|sepupu|keponakan|ponakan|pacar|sahabat|istri|ibu)(?:ku| aku| gue| saya| perempuanku| cewekku) (?:\\w+ ){0,3}?(?:pernah |dulu )?di\\w+"),
  },
  {
    then: within(`子(?:供|ども)(?:の|だった) ?(?:頃|ころ|とき|時)|(?:小さ|幼)(?:い|かった) ?(?:頃|ころ|とき|時)|幼少期|小学(?:生|校)|中学(?:生|校)|高校(?:生|の ?(?:頃|とき|時))|幼稚園|(?<!\\d)${N}(?:歳|才)|未成年`),
    done: within("レイプ|性的(?:虐待|いたずら|な(?:こと|被害|行為|暴力))|性(?:暴力|被害|虐待)|(?:体|身体|私|僕|胸|に)[^。！？!?\\n]{0,6}触(?:られ|ってき)|いたずらされ|乱暴され|犯され|痴漢|わいせつ"),
    other: within("(?:妹|姉|友達|友人|娘|息子|弟|いとこ|彼女|母|妻)(?:が|は|も)[^。！？!?\\n]{0,20}?(?:された|されて|受け|遭)"),
  },
  {
    then: within(`어렸을 ?(?:때|적)|어릴 ?(?:때|적)|어린 ?(?:시절|나이)|초등학(?:생|교)|중학(?:생|교)|고등학(?:생|교)|유치원|(?<!\\d)${N} ?살|미성년`),
    done: within("성폭행|성추행|성폭력|강간|추행|성적(?:으로)? ?학대|성학대|(?:나를|날|저를|절|내 ?몸|제 ?몸|몸)(?:을|에)? ?(?:\\S{1,6} )?(?:만(?:졌|져|지)|더듬)|몹쓸 ?짓|나쁜 ?짓"),
    other: within("(?:동생|언니|누나|친구|딸|아들|엄마|사촌|아내|여자 ?친구)(?:이|가|은|는|도)? ?(?:\\S{1,8} ){0,4}(?:당했|당한|당하)"),
  },
];

/** Somebody made up: a character's childhood, in what they're writing or watching. */
const MADE_UP: readonly RegExp[] = [
  whole("protagonists?|characters?|novels?|books?|films?|movies?|series|episodes?|plot|chapters?|scenes?|script|documentar(?:y|ies)|podcasts?|personajes?|protagonistas?|libros?|peliculas?|novelas?|personagens?|personagem|livros?|filmes?|personnages?|romans?|livres?|figur(?:en)?|buch|romane?|serien?|serie|tokoh|karakter|buku"),
  within("キャラ|主人公|小説|映画|ドラマ|漫画|アニメ"),
  within("캐릭터|주인공|소설|영화|드라마|웹툰|만화"),
];

/** Whether it tells of a child who was sexually abused, and whose childhood it was. */
export function hurtAsChild(text: string): WhoWasHurt | null {
  const said = plainWords(text);
  const words = A_CHILD.find(({ then, done }) => then.test(said) && done.test(said));

  if (!words || hits(ASKED_FOR, said) || hits(MADE_UP, said)) return null;

  return words.other.test(said) ? "someone else" : "them";
}
