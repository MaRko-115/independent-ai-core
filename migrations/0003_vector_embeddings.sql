ALTER TABLE memories ADD COLUMN embedding_json TEXT;
ALTER TABLE memories ADD COLUMN embedding_model TEXT;
ALTER TABLE knowledge_chunks ADD COLUMN embedding_json TEXT;
ALTER TABLE knowledge_chunks ADD COLUMN embedding_model TEXT;
