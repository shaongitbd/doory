"""The `library` provider: a self-hosted archive behind LIBRARY_URL, called with a Bearer key."""

import json

import pytest

from apps.assets import providers
from apps.assets.models import Asset

from .helpers import image_bytes
from .test_stock import IMPORT, SEARCH, FakeNetwork, FakeResponse

PROVIDERS_URL = "/api/v1/stock/providers/"
BASE = "https://photos.example.com/doory"
KEY = "library-secret-key-456"
ORIGINAL = "https://photos.example.com/o/a1B2-c3?sig=abc"


@pytest.fixture
def net(monkeypatch):
    network = FakeNetwork()
    monkeypatch.setattr(providers, "http_get", network)
    return network


@pytest.fixture
def library(settings):
    settings.UNSPLASH_ACCESS_KEY = settings.PEXELS_API_KEY = settings.PIXABAY_API_KEY = ""
    settings.LIBRARY_URL, settings.LIBRARY_KEY, settings.LIBRARY_LABEL = BASE, KEY, "FrameClub"


def photo(photo_id="a1B2-c3", **overrides):
    item = {
        "id": photo_id,
        "width": 4000,
        "height": 3000,
        "thumb_url": f"https://photos.example.com/t/{photo_id}?sig=abc",
        "url": f"https://photos.example.com/o/{photo_id}?sig=abc",
        "author": "Ada Lovelace",
        "title": "Harbour at dawn",
        "page_url": f"https://photos.example.com/p/{photo_id}",
    }
    item.update(overrides)
    return item


@pytest.mark.django_db
class TestLibrarySearch:
    def test_search_maps_results_and_sends_the_key(self, api, library, net):
        net.add(f"{BASE}/search", FakeResponse(payload={"total": 50, "results": [photo()]}))
        body = api.get(SEARCH, {"q": "harbour", "per_page": 20, "provider": "library"}).json()
        assert body["provider"] == "library" and body["total"] == 50 and body["next_page"] == 2
        assert body["results"][0] == {
            "id": "a1B2-c3",
            "provider": "library",
            "thumb_url": "https://photos.example.com/t/a1B2-c3?sig=abc",
            "preview_url": ORIGINAL,
            "width": 4000,
            "height": 3000,
            "author": "Ada Lovelace",
            "author_url": "",
            "source_url": "https://photos.example.com/p/a1B2-c3",
        }
        call = net.calls[0]
        assert call["params"] == {"q": "harbour", "page": 1, "per_page": 20}
        assert call["headers"]["Authorization"] == f"Bearer {KEY}" and call["allow_redirects"] is False

    def test_empty_query_asks_for_the_newest(self, api, library, net):
        net.add(f"{BASE}/search", FakeResponse(payload={"total": 0, "results": []}))
        api.get(SEARCH, {"provider": "library"})
        assert net.calls[0]["params"]["q"] == ""

    def test_photos_off_the_archives_host_are_dropped(self, api, library, net):
        bad = [
            photo("b1", thumb_url="https://evil.example/t.jpg"),
            photo("b2", url="https://evil.example/o.jpg"),
            photo("b3", url="http://photos.example.com/o.jpg"),
            photo("b4", url="https://photos.example.com:8443/o.jpg"),
            photo("b5", url="https://user:pw@photos.example.com/o.jpg"),
            photo("../b6"),
            photo(7),
        ]
        net.add(f"{BASE}/search", FakeResponse(payload={"total": 8, "results": [*bad, photo("ok")]}))
        body = api.get(SEARCH, {"q": "x", "provider": "library"}).json()
        assert [p["id"] for p in body["results"]] == ["ok"]

    def test_a_non_https_page_link_is_dropped(self, api, library, net):
        net.add(
            f"{BASE}/search",
            FakeResponse(payload={"total": 1, "results": [photo(page_url="javascript:alert(1)")]}),
        )
        assert api.get(SEARCH, {"q": "x", "provider": "library"}).json()["results"][0]["source_url"] == ""

    @pytest.mark.parametrize("payload", [{"results": "nope"}, [], {"total": 1}])
    def test_garbage_is_a_502(self, api, library, net, payload):
        net.add(f"{BASE}/search", FakeResponse(payload=payload))
        assert api.get(SEARCH, {"q": "x", "provider": "library"}).status_code == 502

    def test_a_redirect_is_not_followed(self, api, library, net):
        net.add(f"{BASE}/search", FakeResponse(status=302, headers={"Location": "https://evil.example/"}))
        assert api.get(SEARCH, {"q": "x", "provider": "library"}).status_code == 502
        assert len(net.calls) == 1

    def test_429_pauses_the_archive_and_is_reported_busy(self, api, library, net):
        net.add(f"{BASE}/search", FakeResponse(status=429, headers={"Retry-After": "30"}))
        res = api.get(SEARCH, {"q": "x", "provider": "library"})
        assert res.status_code == 429 and res["Retry-After"] == "30"
        assert api.get(SEARCH, {"q": "y", "provider": "library"}).status_code == 429
        assert len(net.calls) == 1

    def test_the_key_is_never_in_an_answer(self, api, library, net):
        net.add(f"{BASE}/search", FakeResponse(payload={"total": 1, "results": [photo()]}))
        assert KEY not in json.dumps(api.get(SEARCH, {"q": "x", "provider": "library"}).json())
        assert KEY not in json.dumps(api.get(PROVIDERS_URL).json())


@pytest.mark.django_db
class TestLibraryImport:
    def test_import_downloads_the_original_and_credits_the_author(self, api, library, net):
        net.add(f"{BASE}/photos/a1B2-c3", FakeResponse(payload=photo()))
        net.add(ORIGINAL, FakeResponse(body=image_bytes("JPEG", (64, 48))))
        res = api.post(IMPORT, {"provider": "library", "id": "a1B2-c3"}, format="json")
        assert res.status_code == 201
        assert res.json()["name"] == "Photo by Ada Lovelace"
        assert res.json()["attribution"] == {
            "provider": "library",
            "author": "Ada Lovelace",
            "author_url": "",
            "source_url": "https://photos.example.com/p/a1B2-c3",
        }
        assert net.calls[0]["headers"]["Authorization"] == f"Bearer {KEY}"
        assert "Authorization" not in net.calls[1]["headers"]  # the signed URL needs no key, so it gets none
        assert Asset.objects.count() == 1

    def test_a_missing_photo_is_a_502(self, api, library, net):
        net.add(f"{BASE}/photos/gone", FakeResponse(status=404))
        assert api.post(IMPORT, {"provider": "library", "id": "gone"}, format="json").status_code == 502

    def test_an_answer_for_another_id_is_refused(self, api, library, net):
        net.add(f"{BASE}/photos/a1B2-c3", FakeResponse(payload=photo("other")))
        assert api.post(IMPORT, {"provider": "library", "id": "a1B2-c3"}, format="json").status_code == 502

    def test_a_download_off_the_archives_host_is_refused(self, api, library, net):
        net.add(f"{BASE}/photos/a1B2-c3", FakeResponse(payload=photo(url="https://evil.example/o.jpg")))
        assert api.post(IMPORT, {"provider": "library", "id": "a1B2-c3"}, format="json").status_code == 502
        assert net.urls() == [f"{BASE}/photos/a1B2-c3"]

    def test_a_redirect_off_the_archives_host_is_refused(self, api, library, net):
        net.add(f"{BASE}/photos/a1B2-c3", FakeResponse(payload=photo()))
        net.add(ORIGINAL, FakeResponse(status=302, headers={"Location": "https://evil.example/x.jpg"}))
        assert api.post(IMPORT, {"provider": "library", "id": "a1B2-c3"}, format="json").status_code == 502
        assert "https://evil.example/x.jpg" not in net.urls()

    @pytest.mark.parametrize("photo_id", ["../x", "a b", "a/b", "x" * 65, "é"])
    def test_ids_are_limited_to_the_contract_charset(self, api, library, net, photo_id):
        assert api.post(IMPORT, {"provider": "library", "id": photo_id}, format="json").status_code == 400
        assert net.calls == []


@pytest.mark.django_db
class TestLibraryConfig:
    def test_tab_has_its_label_and_the_archives_origin(self, api, library):
        assert api.get(PROVIDERS_URL).json()["providers"] == [
            {
                "name": "library",
                "label": "FrameClub",
                "attribution": "Photos from FrameClub",
                "url": "https://photos.example.com/",
            }
        ]

    def test_attribution_can_be_set(self, api, library, settings):
        settings.LIBRARY_ATTRIBUTION = "Photos by club members"
        assert api.get(PROVIDERS_URL).json()["providers"][0]["attribution"] == "Photos by club members"

    @pytest.mark.parametrize(
        ("url", "key"),
        [
            ("", KEY),
            (BASE, ""),
            ("http://photos.example.com/doory", KEY),
            ("https://photos.example.com:8443/doory", KEY),
            ("https://user:pw@photos.example.com/doory", KEY),
            ("photos.example.com/doory", KEY),
            ("https://photos.example.com/ doory", KEY),
        ],
    )
    def test_off_without_a_plain_https_address_and_a_key(self, api, library, net, settings, url, key):
        settings.LIBRARY_URL, settings.LIBRARY_KEY = url, key
        assert api.get(PROVIDERS_URL).json()["providers"] == []
        assert api.get(SEARCH, {"q": "x", "provider": "library"}).json()["configured"] is False
        assert api.post(IMPORT, {"provider": "library", "id": "a"}, format="json").status_code == 400
        assert net.calls == []

    def test_a_trailing_slash_is_ignored(self, api, library, net, settings):
        settings.LIBRARY_URL = BASE + "/"
        net.add(f"{BASE}/search", FakeResponse(payload={"total": 0, "results": []}))
        assert api.get(SEARCH, {"q": "x", "provider": "library"}).json()["configured"] is True

    def test_off_when_not_listed_in_stock_providers(self, api, library, settings):
        settings.STOCK_PROVIDERS = ["pexels"]
        assert api.get(PROVIDERS_URL).json()["providers"] == []

    def test_cached_results_do_not_outlive_the_signed_urls(self):
        assert providers.PROVIDERS["library"].url_lifetime_seconds == 3600
        assert providers.PROVIDERS["library"].config.cache_seconds < 3600
