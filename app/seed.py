from sqlmodel import Session, select

from app.models import CafeTable, MenuItem

MENU = [
    # coffee
    ("Espresso", "Podwójne espresso z ziaren z Etiopii i Brazylii, palonych we Wrocławiu.", "kawa", 9, [], []),
    ("Flat white", "Podwójne espresso i aksamitne mleko.", "kawa", 14, [], ["mleko"]),
    ("Cappuccino", "Klasyka: espresso, mleko i gęsta pianka.", "kawa", 13, [], ["mleko"]),
    ("Latte owsiane", "Espresso z mlekiem owsianym.", "kawa", 15, ["vegan"], ["gluten"]),
    ("Cold brew", "Kawa parzona na zimno przez 16 godzin, podawana z lodem.", "kawa", 15, ["vegan", "nowość"], []),
    ("Drip V60", "Kawa przelewowa z ziaren dnia. Zapytaj baristę o pochodzenie.", "kawa", 16, ["vegan"], []),
    # tea & others
    ("Herbata liściasta", "Do wyboru: earl grey, sencha, rooibos lub mięta.", "herbata", 12, ["vegan", "bez glutenu"], []),
    ("Matcha latte", "Japońska matcha z mlekiem lub napojem roślinnym.", "herbata", 18, [], ["mleko"]),
    ("Gorąca czekolada", "Gęsta czekolada 70% z bitą śmietaną.", "herbata", 16, ["bez glutenu"], ["mleko"]),
    ("Lemoniada rabarbarowa", "Domowa lemoniada z rabarbarem i miętą.", "herbata", 14, ["vegan", "bez glutenu"], []),
    # breakfast
    ("Jajka po benedyktyńsku", "Jajka w koszulce, sos holenderski, szpinak, chałka.", "śniadania", 32, [], ["jaja", "gluten", "mleko"]),
    ("Szakszuka", "Jajka w pikantnym sosie pomidorowym, feta, pieczywo na zakwasie.", "śniadania", 29, [], ["jaja", "gluten", "mleko"]),
    ("Owsianka z owocami", "Owsianka na napoju owsianym, owoce sezonowe, masło orzechowe.", "śniadania", 22, ["vegan"], ["gluten", "orzechy"]),
    ("Tost z awokado", "Chleb na zakwasie, pasta z awokado, pomidorki, kiełki.", "śniadania", 27, ["vegan"], ["gluten"]),
    ("Granola z jogurtem", "Domowa granola, jogurt grecki, miód, borówki.", "śniadania", 21, ["bez glutenu"], ["mleko", "orzechy"]),
    # cakes
    ("Sernik wrocławski", "Puszysty sernik na kruchym spodzie.", "ciasta", 17, [], ["jaja", "gluten", "mleko"]),
    ("Szarlotka na ciepło", "Z lodami waniliowymi.", "ciasta", 18, [], ["jaja", "gluten", "mleko"]),
    ("Brownie bez glutenu", "Czekoladowe brownie z orzechami włoskimi.", "ciasta", 16, ["bez glutenu"], ["jaja", "orzechy"]),
    ("Cynamonka", "Drożdżowa bułka z cynamonem i kardamonem.", "ciasta", 12, ["nowość"], ["gluten", "mleko"]),
    ("Ciasto marchewkowe vegan", "Z kremem z nerkowców.", "ciasta", 17, ["vegan"], ["gluten", "orzechy"]),
    # lunch
    ("Zupa dnia", "Zapytaj obsługę. Zawsze z pieczywem na zakwasie.", "lunch", 18, ["vegan"], ["gluten"]),
    ("Pierogi ruskie", "Ręcznie lepione, z cebulką i kwaśną śmietaną.", "lunch", 31, [], ["gluten", "mleko"]),
    ("Sałatka z kozim serem", "Mix sałat, ser kozi, gruszka, orzechy, sos miodowo-musztardowy.", "lunch", 34, ["bez glutenu"], ["mleko", "orzechy", "gorczyca"]),
    ("Bowl z falafelem", "Kasza bulgur, falafel, hummus, warzywa pieczone, tahini.", "lunch", 33, ["vegan"], ["gluten", "sezam"]),
]

TABLES = [
    ("Okno 1", 2, "przy oknie"), ("Okno 2", 2, "przy oknie"),
    ("Sala 1", 4, "sala"), ("Sala 2", 4, "sala"), ("Sala 3", 4, "sala"),
    ("Ogródek 1", 4, "ogródek"),
    ("Duży stół", 6, "sala"), ("Loża", 8, "sala"),
]


def seed(session: Session) -> None:
    if session.exec(select(MenuItem)).first():
        return
    for name, desc, cat, price, tags, allergens in MENU:
        session.add(MenuItem(name=name, description=desc, category=cat, price=price, tags=tags, allergens=allergens))
    for label, seats, area in TABLES:
        session.add(CafeTable(label=label, seats=seats, area=area))
    session.commit()
