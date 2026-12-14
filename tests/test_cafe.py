from datetime import date, datetime, time, timedelta

from app import booking


def next_weekday(weekday: int) -> date:
    """Next given weekday at least 2 days from now (so no slot is in the past)."""
    d = date.today() + timedelta(days=2)
    while d.weekday() != weekday:
        d += timedelta(days=1)
    return d


def test_slots_follow_opening_hours():
    monday = next_weekday(0)
    slots = booking.slots_for(monday)
    assert slots[0] == time(8, 0)
    assert slots[-1] == time(18, 30)  # 18:30 + 90 min = 20:00 closing
    assert len(slots) == 22


def test_no_slots_in_the_past(client):
    from sqlmodel import Session

    from app.database import engine

    day = next_weekday(0)
    now = datetime.combine(day, time(12, 10))  # pretend it is 12:10 on that day
    with Session(engine) as session:
        slots = booking.free_slots(session, day, 2, now=now)
    assert slots[0] == time(12, 30)


def test_overlaps():
    assert booking.overlaps(time(10), time(11, 30), time(11), time(12, 30))
    assert not booking.overlaps(time(10), time(11, 30), time(11, 30), time(13))  # back to back is fine


def test_menu_and_filters(client):
    all_items = client.get("/api/menu").json()
    assert len(all_items) > 20
    coffee = client.get("/api/menu", params={"category": "kawa"}).json()
    assert coffee and all(i["category"] == "kawa" for i in coffee)
    vegan = client.get("/api/menu", params={"tag": "vegan"}).json()
    assert vegan and all("vegan" in i["tags"] for i in vegan)
    found = client.get("/api/menu", params={"q": "sernik"}).json()
    assert [i["name"] for i in found] == ["Sernik wrocławski"]


def test_slots_endpoint(client):
    day = next_weekday(2)
    r = client.get("/api/slots", params={"day": day.isoformat(), "guests": 2}).json()
    assert r["open"] and "10:00" in r["slots"]


def book(client, day, start="10:00", guests=2, email="ola@example.com"):
    return client.post(
        "/api/reservations",
        json={
            "day": day.isoformat(),
            "start": start,
            "guests": guests,
            "name": "Ola Test",
            "email": email,
            "consent": True,
        },
    )


def test_reservation_flow(client):
    day = next_weekday(3)
    r = book(client, day)
    assert r.status_code == 201
    res = r.json()
    assert len(res["code"]) == 6 and res["table"].startswith("Okno")  # smallest table for 2 people

    found = client.get(f"/api/reservations/{res['code']}", params={"email": "OLA@example.com"})
    assert found.status_code == 200

    wrong = client.get(f"/api/reservations/{res['code']}", params={"email": "other@example.com"})
    assert wrong.status_code == 404

    cancelled = client.post(f"/api/reservations/{res['code']}/cancel", params={"email": "ola@example.com"})
    assert cancelled.json()["cancelled"] is True


def test_table_runs_out(client):
    """The café has one table for 8 people. A second group of 8 at the same time gets 409."""
    day = next_weekday(4)
    assert book(client, day, "12:00", guests=8).status_code == 201
    assert book(client, day, "12:30", guests=8).status_code == 409  # overlaps 12:00-13:30
    assert book(client, day, "13:30", guests=8).status_code == 201  # starts when the first ends
    slots = client.get("/api/slots", params={"day": day.isoformat(), "guests": 8}).json()["slots"]
    assert "12:30" not in slots and "11:00" not in slots


def test_rejects_bad_time(client):
    day = next_weekday(0)
    assert book(client, day, "07:00").status_code == 422  # before opening
    assert book(client, day, "10:15").status_code == 422  # not a 30-minute slot
    assert book(client, day, "19:00").status_code == 422  # would end after closing


def test_rejects_past_and_far_dates(client):
    assert book(client, date.today() - timedelta(days=1)).status_code == 422
    assert book(client, date.today() + timedelta(days=90)).status_code == 422


def test_admin_needs_token(client):
    day = next_weekday(4).isoformat()
    assert client.get("/api/admin/reservations", params={"day": day}).status_code == 401
    ok = client.get("/api/admin/reservations", params={"day": day}, headers={"X-Admin-Token": "test-token"})
    assert ok.status_code == 200 and len(ok.json()) >= 2


def test_frontend_is_served(client):
    r = client.get("/")
    assert r.status_code == 200 and "Ziarno na Moście" in r.text


ADMIN = {"X-Admin-Token": "test-token"}


def test_consent_is_required(client):
    day = next_weekday(1)
    r = client.post(
        "/api/reservations",
        json={
            "day": day.isoformat(),
            "start": "10:00",
            "guests": 2,
            "name": "Ola",
            "email": "o@example.com",
        },
    )
    assert r.status_code == 422
    r = client.post(
        "/api/reservations",
        json={
            "day": day.isoformat(),
            "start": "10:00",
            "guests": 2,
            "name": "Ola",
            "email": "o@example.com",
            "consent": False,
        },
    )
    assert r.status_code == 422


def test_guest_can_delete_their_data(client):
    code = book(client, next_weekday(1), "14:00", email="del@example.com").json()["code"]
    assert client.delete(f"/api/reservations/{code}", params={"email": "del@example.com"}).status_code == 204
    assert client.get(f"/api/reservations/{code}", params={"email": "del@example.com"}).status_code == 404


def test_menu_has_photos(client):
    items = client.get("/api/menu").json()
    assert all(i["image_url"].startswith("https://images.pexels.com/") for i in items)


def test_staff_hides_item_and_changes_price(client):
    item = client.get("/api/admin/menu", headers=ADMIN).json()[0]
    r = client.patch(f"/api/admin/menu/{item['id']}", json={"available": False, "price": 10.5}, headers=ADMIN)
    assert r.status_code == 200 and r.json()["price"] == 10.5
    assert item["id"] not in [i["id"] for i in client.get("/api/menu").json()]
    client.patch(f"/api/admin/menu/{item['id']}", json={"available": True}, headers=ADMIN)


def test_staff_marks_guest_and_stats(client):
    day = next_weekday(5)
    a = book(client, day, "10:00", email="a@example.com").json()["code"]
    b = book(client, day, "11:00", email="b@example.com").json()["code"]
    assert (
        client.patch(f"/api/admin/reservations/{a}", json={"status": "arrived"}, headers=ADMIN).json()["status"]
        == "arrived"
    )
    client.patch(f"/api/admin/reservations/{b}", json={"status": "no_show"}, headers=ADMIN)
    plan = client.get("/api/admin/reservations", params={"day": day.isoformat()}, headers=ADMIN).json()
    assert {p["code"] for p in plan} >= {a, b} and all("email" in p for p in plan)
    stats = client.get("/api/admin/stats", params={"days": 14}, headers=ADMIN).json()
    assert stats["no_show_rate"] > 0 and "10:00" in stats["popular_hours"]


def test_old_personal_data_is_anonymized(client):
    from datetime import time as dtime

    from sqlmodel import Session, select

    from app.database import engine
    from app.models import Reservation
    from app.privacy import anonymize_old_reservations

    with Session(engine) as s:
        s.add(
            Reservation(
                code="OLD001",
                table_id=1,
                day=date.today() - timedelta(days=40),
                start=dtime(10),
                end=dtime(11, 30),
                guests=2,
                name="Jan Kowalski",
                email="jan@example.com",
                phone="123",
            )
        )
        s.commit()
        assert anonymize_old_reservations(s) >= 1
        old = s.exec(select(Reservation).where(Reservation.code == "OLD001")).one()
        assert old.name == "—" and old.phone is None and old.anonymized


def test_booking_rate_limit(client):
    from app import privacy

    privacy.booking_limiter.hits.clear()
    day = next_weekday(6)
    codes = [
        book(client, day, t, email=f"r{i}@example.com").status_code
        for i, t in enumerate(["10:00", "10:30", "11:00", "11:30", "12:00", "12:30"])
    ]
    assert codes[:5] == [201] * 5 and codes[5] == 429
