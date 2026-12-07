import sqlite3
import unittest
from pathlib import Path

class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        for path in sorted(Path('migrations').glob('*.sql')):
            self.db.executescript(path.read_text())
        self.db.execute("INSERT INTO vs_jobs(id,tenant_id,client_id,quote_id,title,quote_revision,quote_snapshot,net_cents,gross_cents) VALUES('j','t','c','q','Test',1,'{}',10000,12200)")
        self.db.execute("INSERT INTO vs_stock(id,tenant_id,sku,name,kind,unit_cost_cents) VALUES('s','t','S','Glass','lastra',100)")
    def tearDown(self):
        self.db.close()
    def move(self,key,kind,qty,job=None,tenant='t'):
        self.db.execute("INSERT INTO vs_stock_moves(id,tenant_id,stock_id,job_id,kind,qty) VALUES(?,?,'s',?,?,?)",(key,tenant,job,kind,qty))
    def test_inventory(self):
        self.move('1','carico',5)
        self.move('2','riserva',4,'j')
        with self.assertRaises(sqlite3.IntegrityError):
            self.move('3','scarico',2)
        with self.assertRaises(sqlite3.IntegrityError):
            self.move('4','consumo',5,'j')
        with self.assertRaises(sqlite3.IntegrityError):
            self.move('5','carico',1,tenant='other')
        self.move('6','consumo',3,'j')
        self.move('7','rilascio',1,'j')
        self.move('8','scarico',2)
        with self.assertRaises(sqlite3.IntegrityError):
            self.move('9','scarico',1)
    def document(self,key,net,vat,kind='fattura',reference=None):
        self.db.execute("INSERT INTO vs_documents(id,tenant_id,job_id,client_id,kind,reference_id,year,issued_on,description,net_cents,vat_cents,gross_cents,snapshot) VALUES(?,'t','j','c',?,?,2026,'2026-12-07','test',?,?,?,'{}')",(key,kind,reference,net,vat,net+vat))
    def register(self,key):
        self.db.execute("UPDATE vs_documents SET status='registrato' WHERE id=?",(key,))
    def test_finance(self):
        self.document('f',10000,2200)
        self.register('f')
        self.document('extra',100,22)
        with self.assertRaises(sqlite3.IntegrityError):
            self.register('extra')
        self.document('nc',1000,220,'nota_credito','f')
        self.register('nc')
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO vs_receipts(id,tenant_id,document_id,amount_cents,paid_on,method) VALUES('r','t','f',12200,'2026-12-07','bonifico')")
        self.db.execute("INSERT INTO vs_receipts(id,tenant_id,document_id,amount_cents,paid_on,method) VALUES('r','t','f',10980,'2026-12-07','bonifico')")
    def test_supplier_payments(self):
        self.db.execute("INSERT INTO vs_supplier_bills(id,tenant_id,supplier_id,number,issued_on,net_cents,vat_cents,description) VALUES('b','t','sup','1','2026-12-07',10000,2200,'test')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO vs_supplier_payments(id,tenant_id,bill_id,amount_cents,paid_on,method) VALUES('p','t','b',12201,'2026-12-07','bonifico')")

if __name__ == '__main__':
    unittest.main()
