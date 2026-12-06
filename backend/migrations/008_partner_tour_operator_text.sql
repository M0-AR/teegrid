alter table reservation_requests
  alter column tour_operator_id type text using tour_operator_id::text;

alter table bookings
  alter column tour_operator_id type text using tour_operator_id::text;
