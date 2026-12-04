begin;
alter table public.rv_mail_connections drop constraint if exists rv_mail_connections_provider_check;
alter table public.rv_mail_connections add constraint rv_mail_connections_provider_check check(provider in ('google','microsoft','smtp'));
commit;
