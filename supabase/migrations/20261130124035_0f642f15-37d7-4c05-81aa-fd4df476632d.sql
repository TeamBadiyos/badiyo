DO $migration$
DECLARE
  source text;
  original_insert text;
  solar_insert text := $solar$
    IF NULLIF(v_p->>'solar_system_kw', '') IS NOT NULL THEN
      INSERT INTO public.bookings (
        user_id, address_id, price_option_id, service_category_id, city_id,
        solar_system_kw, service_duration_minutes, service_label, price,
        slot_type, scheduled_date, scheduled_time_slot, status,
        razorpay_order_id, razorpay_payment_id, booking_lat, booking_lng, customer_note
      ) VALUES (
        v_intent.user_id, NULLIF(v_p->>'address_id','')::uuid,
        COALESCE(NULLIF(v_p->>'price_option_id','')::uuid, NULLIF(v_p->>'item_id','')::uuid),
        NULLIF(v_p->>'service_category_id','')::uuid, NULLIF(v_p->>'city_id','')::uuid,
        (v_p->>'solar_system_kw')::numeric,
        COALESCE((v_p->>'service_duration_minutes')::int, 0),
        COALESCE(v_p->>'service_label', 'Clean Solar'),
        COALESCE(NULLIF(v_p->>'base_price','')::numeric, v_intent.amount / 100.0),
        COALESCE(v_p->>'slot_type', 'scheduled'),
        NULLIF(v_p->>'scheduled_date','')::date, NULLIF(v_p->>'scheduled_time_slot',''),
        'confirmed', _order_id, _payment_id,
        NULLIF(v_p->>'booking_lat','')::double precision,
        NULLIF(v_p->>'booking_lng','')::double precision,
        NULLIF(v_p->>'customer_note','')
      ) RETURNING id INTO v_booking_id;
    ELSE
$solar$;
BEGIN
  SELECT pg_get_functiondef('public.system_fulfill_payment_intent(text,text)'::regprocedure) INTO source;
  IF source LIKE '%(v_p->>''solar_system_kw'')::numeric%' THEN
    RAISE EXCEPTION 'Solar recovery branch already exists; inspect before replacing';
  END IF;
  original_insert := substring(source FROM '(?s)INSERT INTO public\.bookings \(.*?RETURNING id INTO v_booking_id;');
  IF original_insert IS NULL THEN RAISE EXCEPTION 'Expected recovery insert not found'; END IF;
  -- The old insert is kept byte-for-byte as the ELSE branch for non-Solar bookings.
  source := replace(source, original_insert, solar_insert || original_insert || E'\n    END IF;');
  EXECUTE source;
END;
$migration$;