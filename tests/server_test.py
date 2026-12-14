"""Run from project root with python -m unittest discover -s tests -p '*_test.py'."""
import http.client
import json
import threading
import unittest
from unittest.mock import patch
import yerel


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.srv = yerel.ThreadingHTTPServer(('127.0.0.1', 0), yerel.Handler)
        self.srv.remote = True
        self.srv.host_name = 'test.invalid:8765'
        self.srv.token = 'sample'
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

    def request(self, path='/api/check', origin='https://test.invalid:8765', token='sample', body=b''):
        client = http.client.HTTPConnection(*self.srv.server_address, timeout=3)
        self.addCleanup(client.close)
        client.request('POST', path, body, {'Host': self.srv.host_name, 'Origin': origin,
                                           'X-Alpello': '1', 'Authorization': 'Bearer ' + token})
        response = client.getresponse()
        return response.status, json.load(response)

    def test_access(self):
        self.assertEqual(self.request(token='bad')[0], 401)
        self.assertEqual(self.request(origin='https://other.invalid')[0], 403)
        self.assertEqual(self.request(origin='http://test.invalid:8765')[0], 403)
        with patch.object(yerel, 'check_model', side_effect=OSError()):
            status, result = self.request()
            self.assertEqual(status, 200)
            self.assertFalse(result['ready'])

    def test_vision(self):
        with patch.object(yerel, 'vision', side_effect=TimeoutError()):
            self.assertEqual(self.request('/api/vision', body=b'broken')[0], 422)
            self.assertEqual(self.request('/api/vision', body=b'\xff\xd8')[0], 504)

    def test_pdf(self):
        import pymupdf
        with pymupdf.open() as doc:
            for _ in range(2):
                doc.new_page()
            status, pages = self.request('/api/pdf', body=doc.tobytes())
            self.assertEqual((status, len(pages)), (200, 2))
            for _ in range(14):
                doc.new_page()
            self.assertEqual(self.request('/api/pdf', body=doc.tobytes())[0], 422)
