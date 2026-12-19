-- Notes sur 5 des humoristes (niveau sur scène et niveau MC), utilisées par
-- « ✨ Proposer les line-ups ». Nullable : pas noté = déduit de la priorité.
alter table comedians add column if not exists level smallint check (level between 1 and 5);
alter table comedians add column if not exists mc_level smallint check (mc_level between 1 and 5);
-- Note proposée par Stagely après recherche en ligne (remplacée par `level`
-- dès que l'admin met sa propre note) + justification courte.
alter table comedians add column if not exists level_auto smallint check (level_auto between 1 and 5);
alter table comedians add column if not exists level_auto_reason text;
-- Genre confirmé (par la recherche ou par l'admin) : distingue un « m »
-- vérifié du « m » mis par défaut à la création.
alter table comedians add column if not exists gender_set boolean not null default false;
