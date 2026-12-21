begin;
-- Places are stored apart: the city, its region where the name alone is ambiguous, and the country by
-- name and ISO 3166-1 code (XK for Kosovo). Both new columns may be empty: older applications, older
-- backups and forms opened before this change don't have them.
alter table intake.applications add column region text check(length(region)<=100);
alter table intake.applications add column "countryCode" text check("countryCode" ~ '^[A-Z]{2}$');

create or replace function intake.receive(rid uuid,digest text,a jsonb,version_no int,notice text,opt_in boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 insert into intake.applications(request_id,fingerprint,"fullName",email,whatsapp,city,region,country,"countryCode",role,industries,projects,website,"workNote",instagram,linkedin,social,travel,source,referral,motivation,benefits,contribution,comments,form_version,notice_version,marketing)
 values(rid,digest,a->>'fullName',a->>'email',a->>'whatsapp',a->>'city',nullif(a->>'region',''),a->>'country',nullif(a->>'countryCode',''),a->>'role',
 array(select jsonb_array_elements_text(a->'industries')),a->>'projects',a->>'website',a->>'workNote',a->>'instagram',a->>'linkedin',a->>'social',a->>'travel',a->>'source',a->>'referral',a->>'motivation',array(select jsonb_array_elements_text(a->'benefits')),a->>'contribution',a->>'comments',version_no,notice,opt_in)
 on conflict do nothing;
 return found or exists(select from intake.applications where request_id=rid and fingerprint=digest);
end $$;

-- Applications already here get their code when the country was written in a way we recognise, in
-- English or Dutch. What the applicant wrote stays exactly as it is.
update intake.applications a set "countryCode"=known.code
from (values
 ('afghanistan','AF'),('åland islands','AX'),('åland','AX'),('albania','AL'),('albanië','AL'),('algeria','DZ'),('algerije','DZ'),('american samoa','AS'),
 ('amerikaans-samoa','AS'),('andorra','AD'),('angola','AO'),('anguilla','AI'),('antarctica','AQ'),('antigua and barbuda','AG'),('antigua & barbuda','AG'),('antigua en barbuda','AG'),
 ('argentina','AR'),('argentinië','AR'),('armenia','AM'),('armenië','AM'),('aruba','AW'),('australia','AU'),('australië','AU'),('austria','AT'),
 ('oostenrijk','AT'),('azerbaijan','AZ'),('azerbeidzjan','AZ'),('bahamas','BS'),('bahama''s','BS'),('bahrain','BH'),('bahrein','BH'),('bangladesh','BD'),
 ('barbados','BB'),('belarus','BY'),('belgium','BE'),('belgië','BE'),('belize','BZ'),('benin','BJ'),('bermuda','BM'),('bhutan','BT'),
 ('bolivia','BO'),('bosnia and herzegovina','BA'),('bosnia & herzegovina','BA'),('bosnië en herzegovina','BA'),('botswana','BW'),('bouvet island','BV'),('bouveteiland','BV'),('brazil','BR'),
 ('brazilië','BR'),('british indian ocean territory','IO'),('brits indische oceaanterritorium','IO'),('british virgin islands','VG'),('britse maagdeneilanden','VG'),('brunei','BN'),('bulgaria','BG'),('bulgarije','BG'),
 ('burkina faso','BF'),('burundi','BI'),('cambodia','KH'),('cambodja','KH'),('cameroon','CM'),('kameroen','CM'),('canada','CA'),('cape verde','CV'),
 ('kaapverdië','CV'),('caribbean netherlands','BQ'),('caribisch nederland','BQ'),('cayman islands','KY'),('kaaimaneilanden','KY'),('central african republic','CF'),('centraal-afrikaanse republiek','CF'),('chad','TD'),
 ('tsjaad','TD'),('chile','CL'),('chili','CL'),('china','CN'),('christmas island','CX'),('christmaseiland','CX'),('cocos (keeling) islands','CC'),('cocoseilanden','CC'),
 ('colombia','CO'),('comoros','KM'),('comoren','KM'),('cook islands','CK'),('cookeilanden','CK'),('costa rica','CR'),('côte d''ivoire','CI'),('ivoorkust','CI'),
 ('croatia','HR'),('kroatië','HR'),('cuba','CU'),('curaçao','CW'),('cyprus','CY'),('czechia','CZ'),('tsjechië','CZ'),('denmark','DK'),
 ('denemarken','DK'),('djibouti','DJ'),('dominica','DM'),('dominican republic','DO'),('dominicaanse republiek','DO'),('dr congo','CD'),('congo - kinshasa','CD'),('congo-kinshasa','CD'),
 ('ecuador','EC'),('egypt','EG'),('egypte','EG'),('el salvador','SV'),('equatorial guinea','GQ'),('equatoriaal-guinea','GQ'),('eritrea','ER'),('estonia','EE'),
 ('estland','EE'),('eswatini','SZ'),('ethiopia','ET'),('ethiopië','ET'),('falkland islands','FK'),('falklandeilanden','FK'),('faroe islands','FO'),('faeröer','FO'),
 ('fiji','FJ'),('finland','FI'),('france','FR'),('frankrijk','FR'),('french guiana','GF'),('frans-guyana','GF'),('french polynesia','PF'),('frans-polynesië','PF'),
 ('french southern territories','TF'),('franse gebieden in de zuidelijke indische oceaan','TF'),('gabon','GA'),('gambia','GM'),('georgia','GE'),('georgië','GE'),('germany','DE'),('duitsland','DE'),
 ('ghana','GH'),('gibraltar','GI'),('greece','GR'),('griekenland','GR'),('greenland','GL'),('groenland','GL'),('grenada','GD'),('guadeloupe','GP'),
 ('guam','GU'),('guatemala','GT'),('guernsey','GG'),('guinea','GN'),('guinee','GN'),('guinea-bissau','GW'),('guinee-bissau','GW'),('guyana','GY'),
 ('haiti','HT'),('haïti','HT'),('heard and mcdonald islands','HM'),('heard & mcdonald islands','HM'),('heard en mcdonaldeilanden','HM'),('honduras','HN'),('hong kong','HK'),('hong kong sar china','HK'),
 ('hongkong sar van china','HK'),('hungary','HU'),('hongarije','HU'),('iceland','IS'),('ijsland','IS'),('india','IN'),('indonesia','ID'),('indonesië','ID'),
 ('iran','IR'),('iraq','IQ'),('irak','IQ'),('ireland','IE'),('ierland','IE'),('isle of man','IM'),('israel','IL'),('israël','IL'),
 ('italy','IT'),('italië','IT'),('jamaica','JM'),('japan','JP'),('jersey','JE'),('jordan','JO'),('jordanië','JO'),('kazakhstan','KZ'),
 ('kazachstan','KZ'),('kenya','KE'),('kenia','KE'),('kiribati','KI'),('kosovo','XK'),('kuwait','KW'),('koeweit','KW'),('kyrgyzstan','KG'),
 ('kirgizië','KG'),('laos','LA'),('latvia','LV'),('letland','LV'),('lebanon','LB'),('libanon','LB'),('lesotho','LS'),('liberia','LR'),
 ('libya','LY'),('libië','LY'),('liechtenstein','LI'),('lithuania','LT'),('litouwen','LT'),('luxembourg','LU'),('luxemburg','LU'),('macao','MO'),
 ('macao sar china','MO'),('macau sar van china','MO'),('madagascar','MG'),('madagaskar','MG'),('malawi','MW'),('malaysia','MY'),('maleisië','MY'),('maldives','MV'),
 ('maldiven','MV'),('mali','ML'),('malta','MT'),('marshall islands','MH'),('marshalleilanden','MH'),('martinique','MQ'),('mauritania','MR'),('mauritanië','MR'),
 ('mauritius','MU'),('mayotte','YT'),('mexico','MX'),('micronesia','FM'),('moldova','MD'),('moldavië','MD'),('monaco','MC'),('mongolia','MN'),
 ('mongolië','MN'),('montenegro','ME'),('montserrat','MS'),('morocco','MA'),('marokko','MA'),('mozambique','MZ'),('myanmar','MM'),('myanmar (burma)','MM'),
 ('myanmar (birma)','MM'),('namibia','NA'),('namibië','NA'),('nauru','NR'),('nepal','NP'),('netherlands','NL'),('nederland','NL'),('new caledonia','NC'),
 ('nieuw-caledonië','NC'),('new zealand','NZ'),('nieuw-zeeland','NZ'),('nicaragua','NI'),('niger','NE'),('nigeria','NG'),('niue','NU'),('norfolk island','NF'),
 ('norfolk','NF'),('north korea','KP'),('noord-korea','KP'),('north macedonia','MK'),('noord-macedonië','MK'),('northern mariana islands','MP'),('noordelijke marianen','MP'),('norway','NO'),
 ('noorwegen','NO'),('oman','OM'),('pakistan','PK'),('palau','PW'),('palestine','PS'),('palestinian territories','PS'),('palestijnse gebieden','PS'),('panama','PA'),
 ('papua new guinea','PG'),('papoea-nieuw-guinea','PG'),('paraguay','PY'),('peru','PE'),('philippines','PH'),('filipijnen','PH'),('pitcairn islands','PN'),('pitcairneilanden','PN'),
 ('poland','PL'),('polen','PL'),('portugal','PT'),('puerto rico','PR'),('qatar','QA'),('republic of the congo','CG'),('congo - brazzaville','CG'),('congo-brazzaville','CG'),
 ('réunion','RE'),('romania','RO'),('roemenië','RO'),('russia','RU'),('rusland','RU'),('rwanda','RW'),('saint barthélemy','BL'),('st. barthélemy','BL'),
 ('saint-barthélemy','BL'),('saint helena','SH'),('st. helena','SH'),('sint-helena','SH'),('saint kitts and nevis','KN'),('st. kitts & nevis','KN'),('saint kitts en nevis','KN'),('saint lucia','LC'),
 ('st. lucia','LC'),('saint martin','MF'),('st. martin','MF'),('saint-martin','MF'),('saint pierre and miquelon','PM'),('st. pierre & miquelon','PM'),('saint-pierre en miquelon','PM'),('saint vincent and grenadines','VC'),
 ('st. vincent & grenadines','VC'),('saint vincent en de grenadines','VC'),('samoa','WS'),('san marino','SM'),('são tomé and príncipe','ST'),('são tomé & príncipe','ST'),('sao tomé en principe','ST'),('saudi arabia','SA'),
 ('saoedi-arabië','SA'),('senegal','SN'),('serbia','RS'),('servië','RS'),('seychelles','SC'),('seychellen','SC'),('sierra leone','SL'),('singapore','SG'),
 ('sint maarten','SX'),('sint-maarten','SX'),('slovakia','SK'),('slowakije','SK'),('slovenia','SI'),('slovenië','SI'),('solomon islands','SB'),('salomonseilanden','SB'),
 ('somalia','SO'),('somalië','SO'),('south africa','ZA'),('zuid-afrika','ZA'),('south georgia and south sandwich islands','GS'),('south georgia & south sandwich islands','GS'),('zuid-georgia en zuidelijke sandwicheilanden','GS'),('south korea','KR'),
 ('zuid-korea','KR'),('south sudan','SS'),('zuid-soedan','SS'),('spain','ES'),('spanje','ES'),('sri lanka','LK'),('sudan','SD'),('soedan','SD'),
 ('suriname','SR'),('svalbard and jan mayen','SJ'),('svalbard & jan mayen','SJ'),('spitsbergen en jan mayen','SJ'),('sweden','SE'),('zweden','SE'),('switzerland','CH'),('zwitserland','CH'),
 ('syria','SY'),('syrië','SY'),('taiwan','TW'),('tajikistan','TJ'),('tadzjikistan','TJ'),('tanzania','TZ'),('thailand','TH'),('timor-leste','TL'),
 ('oost-timor','TL'),('togo','TG'),('tokelau','TK'),('tonga','TO'),('trinidad and tobago','TT'),('trinidad & tobago','TT'),('trinidad en tobago','TT'),('tunisia','TN'),
 ('tunesië','TN'),('türkiye','TR'),('turkije','TR'),('turkmenistan','TM'),('turks and caicos islands','TC'),('turks & caicos islands','TC'),('turks- en caicoseilanden','TC'),('tuvalu','TV'),
 ('u.s. outlying islands','UM'),('kleine afgelegen eilanden van de verenigde staten','UM'),('u.s. virgin islands','VI'),('amerikaanse maagdeneilanden','VI'),('uganda','UG'),('oeganda','UG'),('ukraine','UA'),('oekraïne','UA'),
 ('united arab emirates','AE'),('verenigde arabische emiraten','AE'),('united kingdom','GB'),('verenigd koninkrijk','GB'),('united states','US'),('verenigde staten','US'),('uruguay','UY'),('uzbekistan','UZ'),
 ('oezbekistan','UZ'),('vanuatu','VU'),('vatican city','VA'),('vaticaanstad','VA'),('venezuela','VE'),('vietnam','VN'),('wallis and futuna','WF'),('wallis & futuna','WF'),
 ('wallis en futuna','WF'),('western sahara','EH'),('westelijke sahara','EH'),('yemen','YE'),('jemen','YE'),('zambia','ZM'),('zimbabwe','ZW'),('the netherlands','NL'),
 ('holland','NL'),('usa','US'),('united states of america','US'),('uk','GB'),('great britain','GB'),('england','GB'),('scotland','GB'),('wales','GB'),
 ('uae','AE'),('czech republic','CZ'),('turkey','TR'),('belgië / belgique','BE')
) as known(name,code)
where a."countryCode" is null and lower(replace(trim(a.country),'’',''''))=known.name;
commit;
