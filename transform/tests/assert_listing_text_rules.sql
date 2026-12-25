-- The description rules of ADR-0015, pinned on real wordings. Fails with one row
-- per example whose verdict is not the expected one. Free-text rules drift
-- quietly: a pattern widened for one shop can start hiding real homes, and no
-- range or uniqueness test would notice.
with examples as (
    select * from (values
        ('Local de 152 m² con doble posibilidad: actividad comercial o residencial', true,  null),
        ('Planta Baja con Posibilidad de Cambio de Uso a Vivienda en Paterna',       true,  null),
        ('Magnífico bajo comercial en Avenida República Argentina',                  true,  null),
        ('Excelente oportunidad para promotores e inversores. Solar urbano',         true,  null),
        ('Vende en exclusiva edificio con dos viviendas y azotea',                   true,  null),
        ('El inmueble está registrado como local, sin cédula de habitabilidad',      true,  null),
        ('Chalet de 200 m² construidos sobre una parcela rústica de 1.000 m²',       false, null),
        ('Piso luminoso rodeado de locales comerciales y servicios',                 false, null),
        ('Piso en edificio con ascensor y dos viviendas por planta',                 false, null),
        ('Casa para reformar con gran potencial',                                    false, 'needs_work'),
        ('Vivienda que necesita reforma integral',                                   false, 'needs_work'),
        ('Totalmente reformado, no necesita reforma',                                false, 'renovated'),
        ('Piso a estrenar con garaje',                                               false, 'renovated'),
        ('Piso con tres habitaciones y balcón',                                      false, null)
    ) as t(description, not_a_home, condition)
)

select
    description,
    {{ listing_not_a_home('description') }}  as got_not_a_home,
    {{ listing_condition('description') }}   as got_condition
from examples
where {{ listing_not_a_home('description') }} is distinct from not_a_home
   or {{ listing_condition('description') }} is distinct from condition
