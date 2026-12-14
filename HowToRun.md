Terminal 1
ollama serve

Terminal 2
open -a Docker
docker run -d --name qdrant -p 6333:6333 -p 6334:6334 -v "$(pwd)/qdrant_storage:/qdrant/storage" qdrant/qdrant

URL: http://localhost:6333/dashboard

Terminal 3
dotnet run --urls="http://localhost:5005"

Terminal 4
npx ng serve --open

