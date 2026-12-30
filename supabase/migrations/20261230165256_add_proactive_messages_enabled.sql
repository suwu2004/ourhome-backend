ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS proactive_messages_enabled boolean NOT NULL DEFAULT true;

NOTIFY pgrst, 'reload schema';
