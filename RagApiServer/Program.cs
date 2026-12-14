using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.KernelMemory;
using Microsoft.KernelMemory.AI.Ollama;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

// 1. Configure Ollama (Local LLM + Embeddings) & Local Disk Vector Storage
var ollamaConfig = new OllamaConfig
{
    Endpoint = "http://localhost:11434",
    TextModel = new OllamaModelConfig { ModelName = "llama3.1", MaxTokenTotal = 8192 },
    EmbeddingModel = new OllamaModelConfig { ModelName = "nomic-embed-text", MaxTokenTotal = 2048 }
};

var memory = new KernelMemoryBuilder()
    .WithOllamaTextGeneration(ollamaConfig)
    .WithOllamaTextEmbeddingGeneration(ollamaConfig)
    .WithQdrantMemoryDb("http://localhost:6333")
    .WithSimpleFileStorage("rag_files")
    .Build<MemoryServerless>();



builder.Services.AddSingleton<IKernelMemory>(memory);
builder.Services.AddSingleton<HttpClient>();
builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularClient", policy =>
        policy.WithOrigins("http://localhost:4200")
              .AllowAnyHeader()
              .AllowAnyMethod());
});

var app = builder.Build();
app.UseCors("AngularClient");
// Health-check endpoint
app.MapGet("/", () => Results.Ok(new { Status = "Running", Service = "Private RAG API" }));

// 2. ENDPOINT: Upload PDF, Excel (.xlsx), or Image with Tenant Isolation
app.MapPost("/api/documents/upload", async (
    HttpRequest request,
    [FromServices] IKernelMemory km,
    [FromServices] HttpClient http) =>
{
    var tenantId = request.Headers["X-Tenant-Id"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(tenantId))
        return Results.Unauthorized();

    var form = await request.ReadFormAsync();
    var file = form.Files.FirstOrDefault();
    if (file == null || file.Length == 0)
        return Results.BadRequest("No file uploaded.");

    var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
    var docId = $"{tenantId}_{Guid.NewGuid():N}";
    var tempPath = Path.Combine(Path.GetTempPath(), $"{docId}{ext}");

    await using (var stream = File.Create(tempPath))
        await file.CopyToAsync(stream);

    var tags = new TagCollection { { "tenant", tenantId }, { "filename", file.FileName } };

    try
    {
        if (ext == ".xlsx" || ext == ".xls")
        {
            var markdown = ConvertExcelToMarkdown(tempPath, file.FileName);
            await km.ImportTextAsync(markdown, documentId: docId, tags: tags);
        }
        else if (ext == ".png" || ext == ".jpg" || ext == ".jpeg")
        {
            var visionSummary = await ExtractImageContextWithOllamaAsync(http, tempPath, file.FileName);
            await km.ImportTextAsync(visionSummary, documentId: docId, tags: tags);
        }
        else
        {
            await km.ImportDocumentAsync(tempPath, documentId: docId, tags: tags);
        }

        return Results.Ok(new { DocumentId = docId, FileName = file.FileName, Status = "Indexed" });
    }
    finally
    {
        if (File.Exists(tempPath)) File.Delete(tempPath);
    }
});

// 3. ENDPOINT: Query Tenant Documents with Source Citations
app.MapPost("/api/chat/ask", async (
    HttpRequest request,
    [FromBody] AskRequest body,
    [FromServices] IKernelMemory km) =>
{
    var tenantId = request.Headers["X-Tenant-Id"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(tenantId))
        return Results.Unauthorized();

    var filter = MemoryFilters.ByTag("tenant", tenantId);
    var answer = await km.AskAsync(body.Question, filter: filter);

    var sources = answer.RelevantSources
        .Select(s => s.SourceName)
        .Distinct()
        .ToList();

    return Results.Ok(new AskResponse(answer.Result, sources));
});

app.Run("http://0.0.0.0:5005");

// --- Helper 1: Convert Excel (.xlsx) to Clean Markdown Tables ---
static string ConvertExcelToMarkdown(string filePath, string originalName)
{
    var sb = new StringBuilder();
    sb.AppendLine($"# Excel Workbook: {originalName}\n");

    using var workbook = new XLWorkbook(filePath);
    foreach (var sheet in workbook.Worksheets)
    {
        sb.AppendLine($"## Sheet: {sheet.Name}");
        var range = sheet.RangeUsed();
        if (range == null) continue;

        var rows = range.Rows().ToList();
        for (int r = 0; r < rows.Count; r++)
        {
            var cells = rows[r].Cells().Select(c => c.GetFormattedString().Replace("\n", " "));
            sb.AppendLine("| " + string.Join(" | ", cells) + " |");
            if (r == 0)
            {
                var sep = rows[r].Cells().Select(_ => "---");
                sb.AppendLine("| " + string.Join(" | ", sep) + " |");
            }
        }
        sb.AppendLine();
    }
    return sb.ToString();
}

// --- Helper 2: Describe & OCR Images via Local Ollama Vision Model ---
static async Task<string> ExtractImageContextWithOllamaAsync(HttpClient http, string imagePath, string fileName)
{
    var bytes = await File.ReadAllBytesAsync(imagePath);
    var base64 = Convert.ToBase64String(bytes);

    var payload = new
    {
        model = "qwen2.5vl",
        prompt = "Extract all visible text, numbers, tables, and describe key visual details in this image accurately.",
        images = new[] { base64 },
        stream = false
    };

    var response = await http.PostAsJsonAsync("http://localhost:11434/api/generate", payload);
    response.EnsureSuccessStatusCode();
    var json = await response.Content.ReadFromJsonAsync<OllamaGenerateResponse>();
    return $"# Image Document: {fileName}\n\n{json?.Response}";
}

record AskRequest(string Question);
record AskResponse(string Answer, List<string> Sources);
record OllamaGenerateResponse(string Response);