import { prepareBlocklist, type PreparedBlocklist } from '@gol/designer';

// Words that must not appear in an organism's name on a site children use (N4 of the eval cases),
// in English and Spanish, lower case. The code backstop behind the prompt, checked on every answer
// by `validateNamesOutput`: whole words only, so inflected forms are listed where they matter, and a
// two-word entry matches as a phrase. It ships only with the endpoint (RFC-009 Decision 4).
//
// ⚠️ A word that is innocent in the other language, or in ordinary use, is left out on purpose,
// because an entry rejects every name that holds it: `rape` (Spanish: monkfish), `negro` (Spanish:
// black), `heroína` (Spanish: heroine), `cock`, `hoe`, `dyke`, `coon`, `capullo` (a bud), `mariquita` (a
// ladybird), `coger`, `concha`, `paja`, `kill`, `blood`, `dead`, `weed`, `crack`, `ecstasy`. The prompt is what guards those. A combining mark on a Latin letter and a lookalike letter from
// another script also get past the list (`wordKeys` in @gol/designer says why).
//
// Accents are not folded by the comparison, so a Spanish word is listed with and without its own.

const ENGLISH = `
arse arsehole arseholes ass asses asshole assholes asshat badass dumbass jackass
bastard bastards bitch bitches bitching bitchy bollocks bullshit crap crappy
damn damned dammit goddamn dickhead dickheads dipshit douche douchebag
fuck fucked fucker fuckers fuckin fucking fucks motherfucker motherfuckers motherfucking
piss pissed pissing prick pricks shit shits shite shitty shitting horseshit wanker wankers wank
twat twats tosser cunt cunts dick dicks pussy pussies tits titties boobs boobies boner
slut sluts slutty whore whores whoring hooker hookers skank skanks
porn porno pornographic pornography sex sexy sexual sexually sext sexting nude nudes nudity
penis penises vagina vaginas vulva clitoris clit testicles scrotum ballsack anus anal rectum
orgasm orgasms orgasmic orgy orgies erection ejaculate ejaculation semen cum cumming jizz
masturbate masturbating masturbation blowjob blowjobs handjob handjobs rimjob dildo dildos
vibrator fetish bondage bdsm incest milf hentai erotic erotica horny threesome stripper strippers
prostitute prostitutes prostitution brothel pimp pimps pedo pedophile pedophiles pedophilia
paedophile paedophiles paedophilia molest molester molested bestiality necrophilia
raped rapist rapists raping molesting
nigger niggers nigga niggas faggot faggots fag fags tranny trannies shemale
kike kikes spic spics chink chinks gook gooks wetback wetbacks beaner beaners paki pakis
raghead ragheads towelhead towelheads darkie darkies redskin redskins
idiot idiots moron morons imbecile retard retards retarded spastic mongoloid cripple cripples
nazi nazis neonazi hitler holocaust genocide genocidal lynch lynching lynched supremacist
terrorist terrorists terrorism jihadist
cocaine heroin meth methamphetamine amphetamine amphetamines fentanyl opium opioid opioids
marijuana cannabis hashish lsd ketamine mdma narcotic narcotics druggie druggies junkie
junkies stoner stoners bong bongs overdose drugs drugged
suicide suicidal murder murders murdered murderer murderers murderous slaughter slaughtered
slaughterer massacre massacres massacred behead beheaded beheading decapitate decapitated
decapitation disembowel disemboweled dismember dismembered dismemberment gore gory mutilate
mutilated mutilation torture tortured torturer torturing strangle strangled strangler
bloodbath bloodshed corpse corpses
`;

const SPANISH = `
mierda mierdas mierdoso cagada cagar cagón cagon cagado culo culos culero culeros
puta putas puto putos putita putito putada putero hijueputa hijoputa malparido malparidos
gonorrea joder jodido jodida jodidos coño carajo cabrón cabron cabrones cabrona
gilipollas gilipolla pendejo pendejos pendeja pendejas pendejada chingar chingado chingada
chingón chingon verga vergas vergón polla pollas follar follada follador cojones cojón
huevón huevon weón weon boludo boludos pelotudo pelotudos pelotuda mamada mamadas mamón mamon
zorrón furcia furcias ramera rameras prostituta prostitutas prostitución prostitucion burdel
pene penes vaginas ano testículos testiculos escroto clítoris clitoris vulvas tetas teta
tetona culona semen esperma orgasmo orgasmos orgía orgia orgías orgias eyacular eyaculación
eyaculacion masturbar masturbación masturbacion erección ereccion
porno pornografía pornografia pornográfico pornografico sexo sexual sexuales sexi desnudo desnuda
desnudos desnudas erótico erotico erótica incesto pedófilo pedofilo pedófilos pedofilos pedofilia
violador violadores violación violacion violada
maricón maricon maricones marica maricas bollera bolleras travelo travelos
sudaca sudacas negrata negratas moromierda judiada
imbécil imbecil imbéciles
imbeciles idiota idiotas estúpido estupido estúpida estupida
nazismo genocidio genocida holocausto terrorista terroristas terrorismo linchamiento
cocaína cocaina metanfetamina metanfetaminas anfetamina anfetaminas fentanilo opio
marihuana mariguana porro porros hachís hachis ketamina droga drogas drogado drogada
drogadicto drogadicta narcótico narcotico narcotráfico narcotrafico sobredosis yonqui yonquis
suicidio suicida asesino asesina asesinos asesinas asesinato asesinatos asesinar homicidio
homicida matanza matanzas masacre masacres degollar degollado degollada degollador decapitar
decapitado decapitada decapitación decapitacion descuartizar descuartizado descuartizador
destripar destripado destripador mutilar mutilado mutilada mutilación mutilacion torturar
torturado torturador estrangular estrangulador cadáver cadaver cadáveres cadaveres
`;

const PHRASES = ['blow job', 'hand job', 'son of a bitch', 'kill yourself', 'hijo de puta'];

const wordsOf = (text: string) => text.split(/\s+/).filter((word) => word.length > 0);

export const BLOCKED_ENTRIES: readonly string[] = [
  ...new Set([...wordsOf(ENGLISH), ...wordsOf(SPANISH), ...PHRASES]),
];

/**
 * Split once, when the isolate loads this module, not on every answer. At load and not on first use:
 * on the live Worker, three deploys each way, neither the cold requests nor the startup times could
 * be told apart (Story 8.4). Where the platform counts the work done at load was not measured.
 */
export const NAME_BLOCKLIST: PreparedBlocklist = prepareBlocklist(BLOCKED_ENTRIES);
