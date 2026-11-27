-- =====================================================================
-- AF STUDIO 2B — OPTIONAL clean-up of the owner's personal data in PUBLIC studio content.
-- NOT applied automatically. Review, then run once in Supabase → SQL Editor.
--
-- Touches only studio content tables that every visitor of the platform can read and that AF AI
-- uses as its knowledge base (kb_articles) or shows on the Services page (reviews).
-- Never touches accounts, profiles, projects, files, messages or any private user records.
-- Safe to run twice.
-- =====================================================================
begin;

-- «About» article of the AF AI knowledge base: a brand description instead of a personal biography
update public.kb_articles set
  title_ru = 'О студии AF STUDIO',
  title_en = 'About AF STUDIO',
  body_ru  = 'AF STUDIO — студия 3D-визуализации внутри платформы AF STUDIO. Направления: фотореалистичная продуктовая и архитектурная визуализация, character design и motion-графика. Полный цикл: от концепта до финального рендера и композитинга. Сроки — от 3 дней до 6 недель в зависимости от сложности. Работа онлайн.',
  body_en  = 'AF STUDIO is a 3D visualization studio inside the AF STUDIO platform. Focus: photorealistic product and architectural visualization, character design and motion graphics. Full pipeline: from concept to final render and compositing. Timelines from 3 days to 6 weeks depending on complexity. Remote work.'
where topic = 'about';

-- «Contacts» article: the platform channel only (no personal email, phone, messenger or location)
update public.kb_articles set
  title_ru = 'Контакты',
  title_en = 'Contacts',
  body_ru  = 'Связь со студией — через раздел «Сообщения» внутри платформы AF STUDIO (после входа). Работаем онлайн.',
  body_en  = 'Reach the studio through Messages inside the AF STUDIO platform (after signing in). Remote work.'
where topic = 'contacts';

-- the review that mentions the owner by first name: refer to the studio instead
update public.reviews set
  quote_ru = '«Студия сделала визуализацию, которая превзошла все ожидания. Клиенты сразу захотели купить продукт. Работали быстро и без лишних правок.»',
  quote_en = '«The studio delivered a visualization that exceeded all expectations. Clients immediately wanted to buy the product. Fast work, almost no revisions.»'
where author = 'Мария К.';

commit;

-- check: both articles now describe the brand
select topic, title_ru, left(body_ru, 80) as body_ru from public.kb_articles where topic in ('about', 'contacts');
