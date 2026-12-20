-- Optional references only. Access is checked again when rendering the feed.
ALTER TABLE notifications
  ADD COLUMN application_ref uuid,
  ADD COLUMN reception_ref uuid,
  ADD CONSTRAINT one_notice_target CHECK (num_nonnulls(application_ref,reception_ref,political_document)<=1);
