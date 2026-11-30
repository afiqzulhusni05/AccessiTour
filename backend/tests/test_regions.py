"""Every region can be used end to end: the place check knows its map box and address prefixes.

Run from the backend folder:  pytest -v
"""

from app.enums import Region
from app.services.kakao_place import REGION_ADDRESS_PREFIXES, REGION_RECTS


def test_all_of_korea_is_covered():
    assert len(Region) == 17  # 8 special/metropolitan cities + 8 provinces + Jeju
    assert {"SEOUL", "BUSAN", "JEJU", "GYEONGBUK", "JEONBUK", "GANGWON"} <= {r.value for r in Region}


def test_every_region_has_a_search_box_and_address_prefixes():
    for region in Region:
        assert region.value in REGION_RECTS, region
        assert REGION_ADDRESS_PREFIXES.get(region.value), region


def test_search_boxes_are_inside_korea_and_well_formed():
    for region, rect in REGION_RECTS.items():
        lng1, lat1, lng2, lat2 = map(float, rect.split(","))
        assert 124 < lng1 < lng2 < 132 and 33 < lat1 < lat2 < 39, region
