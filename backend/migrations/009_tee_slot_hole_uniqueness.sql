alter table tee_slots
  drop constraint if exists tee_slots_tenant_id_course_id_play_date_start_time_key;

create unique index if not exists tee_slots_tenant_course_date_time_hole_idx
  on tee_slots (tenant_id, course_id, play_date, start_time, hole);
