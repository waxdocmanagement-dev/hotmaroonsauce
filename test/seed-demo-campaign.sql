-- Local QA database only. The public-facing title explicitly identifies this as a demo.
INSERT INTO campaigns VALUES ('demo-black-friday','Black Friday. Unleash the Heat.','Local demo offer. Use DEMO10 for 10% off a simulated order.',0,4102444800000,1)
ON CONFLICT(id) DO NOTHING;
INSERT INTO discounts VALUES ('demo-offer','demo-black-friday','DEMO10','percent',1000,0,0)
ON CONFLICT(id) DO NOTHING;
