-- AF STUDIO Phase 4.2.1 — dedicated keyless weather lookup (Open-Meteo)
-- Generic free search (DuckDuckGo HTML, Wikipedia) cannot answer "what's the weather right now": DuckDuckGo's
-- unofficial endpoint is frequently blocked from server/cloud IPs, and Wikipedia only has encyclopedic climate
-- articles. This adds a dedicated, free, keyless engine (Open-Meteo, no key, no rate limit for normal use) that
-- returns real current numbers for weather questions specifically. Implemented in _shared/web-search.ts.

insert into public.ai_search_engines (id, label, enabled, paid, cost_class, key_env, priority, note) values
  ('openmeteo', 'Open-Meteo (current weather)', true, false, 'free', null, 1,
   'No key, no rate limit for normal use. Only answers weather questions (it extracts a place name from the question); does nothing for other queries.')
on conflict (id) do update set label = excluded.label, note = excluded.note;

select count(*) = 1 as weather_engine_seeded from public.ai_search_engines where id = 'openmeteo' and enabled;
