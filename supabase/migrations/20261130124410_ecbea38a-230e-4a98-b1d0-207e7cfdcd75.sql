-- Rollback-only integration test: no real payment is created and fixture rows,
-- notifications, wallet operations and audit writes are all rolled back.
DO $test$
DECLARE
  fixture record;
  kw numeric;
  quote jsonb;
  option_id uuid;
  category_id uuid;
  minutes int;
  order_id text;
  recovered_id uuid;
  again_id uuid;
  recovered public.bookings%ROWTYPE;
  err text;
BEGIN
  BEGIN
    SELECT b.user_id, b.address_id, b.city_id,
           coalesce(b.booking_lat,a.latitude) AS lat,
           coalesce(b.booking_lng,a.longitude) AS lng
      INTO fixture
      FROM public.bookings b JOIN public.addresses a ON a.id=b.address_id
      WHERE b.user_id IS NOT NULL AND b.city_id=public.default_city_id()
        AND coalesce(b.booking_lat,a.latitude) IS NOT NULL
        AND coalesce(b.booking_lng,a.longitude) IS NOT NULL
      ORDER BY b.created_at DESC LIMIT 1;
    IF fixture.user_id IS NULL THEN RAISE EXCEPTION 'No located customer fixture available'; END IF;

    FOREACH kw IN ARRAY ARRAY[3::numeric,7::numeric] LOOP
      quote := public.app_solar_quote(_city_id => fixture.city_id, _system_kw => kw);
      option_id := (quote->>'price_option_id')::uuid;
      SELECT s.category_id,coalesce(o.estimated_minutes,o.duration_minutes)
        INTO category_id,minutes
        FROM public.service_price_options o JOIN public.services s ON s.id=o.service_id
        WHERE o.id=option_id;
      order_id := 'solar_recovery_test_' || gen_random_uuid()::text;
      INSERT INTO public.payment_intents(user_id,razorpay_order_id,amount,currency,payload)
      VALUES(fixture.user_id,order_id,(quote->>'total')::numeric*100,'INR',
        jsonb_build_object('address_id',fixture.address_id,'city_id',fixture.city_id,
          'price_option_id',option_id,'item_id',option_id,'service_category_id',category_id,
          'solar_system_kw',kw,'base_price',quote->>'price','gst_percent',quote->>'gst_rate',
          'service_duration_minutes',minutes,'service_label','Clean Solar',
          'slot_type','scheduled','scheduled_date',(now() AT TIME ZONE 'Asia/Kolkata')::date+2,
          'scheduled_time_slot','10:00 AM (10:00 AM – 11:00 AM)',
          'booking_lat',fixture.lat,'booking_lng',fixture.lng));
      recovered_id := public.system_fulfill_payment_intent(order_id,'payment_' || order_id);
      IF recovered_id IS NULL THEN
        SELECT last_error INTO err FROM public.payment_intents WHERE razorpay_order_id=order_id;
        RAISE EXCEPTION 'Solar % kW recovery failed: %',kw,err;
      END IF;
      SELECT * INTO recovered FROM public.bookings WHERE id=recovered_id;
      IF recovered.solar_system_kw IS DISTINCT FROM kw THEN RAISE EXCEPTION 'Recovered kW changed'; END IF;
      IF recovered.price_option_id IS DISTINCT FROM option_id THEN RAISE EXCEPTION 'Recovered option changed'; END IF;
      IF recovered.city_id IS DISTINCT FROM fixture.city_id THEN RAISE EXCEPTION 'Recovered city changed'; END IF;
      IF recovered.price IS DISTINCT FROM (quote->>'price')::numeric THEN RAISE EXCEPTION 'Recovered base price differs from Solar quote: % vs %',recovered.price,quote->>'price'; END IF;
      again_id := public.system_fulfill_payment_intent(order_id,'payment_' || order_id);
      IF again_id IS DISTINCT FROM recovered_id THEN RAISE EXCEPTION 'Recovery retry created another booking'; END IF;
    END LOOP;
    -- Deliberately undo every test write, while retaining any real assertion error.
    RAISE EXCEPTION 'solar recovery regression passed' USING ERRCODE='Z9001';
  EXCEPTION WHEN SQLSTATE 'Z9001' THEN
    RAISE NOTICE 'PASS: 3 and 7 kW restored from server intent with correct option, city, price and retry identity; all test writes rolled back';
  END;
END;
$test$;