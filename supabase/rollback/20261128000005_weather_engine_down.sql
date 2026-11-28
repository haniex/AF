-- Rollback for 20261128000005_weather_engine.sql
delete from public.ai_search_engines where id = 'openmeteo';
