/**
 * client/src/pages/import-program.tsx
 *
 * Page: Import Program. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import {
  Upload,
  FileJson,
  FileSpreadsheet,
  FileText,
  ArrowLeft,
  Loader2,
  Eye,
  Dumbbell,
  Calendar,
  Sparkles,
} from "lucide-react";
import { friendlyError } from "@/lib/errors";

interface ImportExercise {
  name: string;
  muscleGroup: string;
  equipment: string;
  sets: number;
  reps: string;
  rpe: number | null;
  restTime: string;
  notes: string;
}

interface ImportWorkout {
  dayNumber: number;
  dayLabel: string;
  exercises: ImportExercise[];
}

interface ImportProgram {
  name: string;
  description: string;
  daysPerWeek: number;
  totalWeeks: number;
  type: string;
  workouts: ImportWorkout[];
}

function parseCSV(csvText: string): ImportProgram {
  const lines = csvText.trim().split("\n");
  if (lines.length < 2) {
    throw new Error("CSV must have a header row and at least one data row");
  }

  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const requiredCols = ["day_number", "day_label", "exercise_name"];
  for (const col of requiredCols) {
    if (!header.includes(col)) {
      throw new Error(`Missing required CSV column: ${col}`);
    }
  }

  const colIndex = (name: string) => header.indexOf(name);

  const workoutMap = new Map<number, ImportWorkout>();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const values = parseCSVLine(line);
    const dayNumber = parseInt(values[colIndex("day_number")] || "1", 10);
    const dayLabel = values[colIndex("day_label")] || `Day ${dayNumber}`;
    const exerciseName = values[colIndex("exercise_name")] || "";

    if (!exerciseName) continue;

    if (!workoutMap.has(dayNumber)) {
      workoutMap.set(dayNumber, {
        dayNumber,
        dayLabel,
        exercises: [],
      });
    }

    const workout = workoutMap.get(dayNumber)!;
    workout.exercises.push({
      name: exerciseName,
      muscleGroup: values[colIndex("muscle_group")] || "Full Body",
      equipment: values[colIndex("equipment")] || "Barbell",
      sets: parseInt(values[colIndex("sets")] || "3", 10),
      reps: values[colIndex("reps")] || "8-10",
      rpe: colIndex("rpe") >= 0 && values[colIndex("rpe")] ? parseFloat(values[colIndex("rpe")]) : null,
      restTime: values[colIndex("rest_time")] || "",
      notes: values[colIndex("notes")] || "",
    });
  }

  const workouts = Array.from(workoutMap.values()).sort(
    (a, b) => a.dayNumber - b.dayNumber
  );

  return {
    name: "Imported Program",
    description: "Imported from CSV",
    daysPerWeek: workouts.length,
    totalWeeks: 8,
    type: "custom",
    workouts,
  };
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export default function ImportProgram() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [jsonText, setJsonText] = useState("");
  const [parsedProgram, setParsedProgram] = useState<ImportProgram | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const jsonFileRef = useRef<HTMLInputElement>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);
  const docFileRef = useRef<HTMLInputElement>(null);

  const docExtractMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/programs/import-document", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Failed to read document" }));
        throw new Error(err.message || "Failed to read document");
      }
      return (await res.json()) as { program: ImportProgram };
    },
    onSuccess: ({ program }) => {
      setParsedProgram(program);
      setJsonText(JSON.stringify(program, null, 2));
      setParseError(null);
      toast({
        title: "Document parsed",
        description: `Extracted ${program.workouts.length} day(s). Review and tap Import.`,
      });
    },
    onError: (e: Error) => {
      setParseError(friendlyError(e));
      toast({ title: "Could not read document", description: e.message, variant: "destructive" });
    },
  });

  function handleDocFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setParsedProgram(null);
    docExtractMutation.mutate(file);
    if (docFileRef.current) docFileRef.current.value = "";
  }

  const importMutation = useMutation({
    mutationFn: async (program: ImportProgram) => {
      const res = await apiRequest("POST", "/api/programs/import", program);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/programs"] });
      toast({
        title: "Program Imported",
        description: "Your program has been successfully imported.",
      });
      setLocation("/programs");
    },
    onError: (error: Error) => {
      toast({
        title: "Import Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  function handlePreview() {
    setParseError(null);
    setParsedProgram(null);
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed.name || !Array.isArray(parsed.workouts)) {
        throw new Error("JSON must contain 'name' and 'workouts' array");
      }
      setParsedProgram(parsed as ImportProgram);
    } catch (e: any) {
      setParseError(friendlyError(e));
    }
  }

  function handleJsonFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      setJsonText(text);
      setParseError(null);
      setParsedProgram(null);
      try {
        const parsed = JSON.parse(text);
        if (parsed.name && Array.isArray(parsed.workouts)) {
          setParsedProgram(parsed as ImportProgram);
        }
      } catch {
        // user can manually preview
      }
    };
    reader.readAsText(file);
    if (jsonFileRef.current) jsonFileRef.current.value = "";
  }

  function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      setParseError(null);
      setParsedProgram(null);
      try {
        const program = parseCSV(text);
        setParsedProgram(program);
        setJsonText(JSON.stringify(program, null, 2));
      } catch (err: any) {
        setParseError(friendlyError(err));
      }
    };
    reader.readAsText(file);
    if (csvFileRef.current) csvFileRef.current.value = "";
  }

  function handleImport() {
    if (!parsedProgram) return;
    importMutation.mutate(parsedProgram);
  }

  const totalExercises = parsedProgram
    ? parsedProgram.workouts.reduce((sum, w) => sum + w.exercises.length, 0)
    : 0;

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLocation("/programs")}
          data-testid="button-back-programs"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Programs
        </Button>
        <h1 className="text-2xl font-bold" data-testid="text-import-title">
          Import Program
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="text-import-subtitle">
          Upload a JSON or CSV file, or paste JSON directly
        </p>
      </div>

      <div className="space-y-4 px-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => jsonFileRef.current?.click()}
            data-testid="button-upload-json"
          >
            <FileJson className="h-4 w-4 mr-1" />
            Upload JSON
          </Button>
          <input
            ref={jsonFileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleJsonFile}
            data-testid="input-json-file"
          />

          <Button
            variant="outline"
            onClick={() => csvFileRef.current?.click()}
            data-testid="button-upload-csv"
          >
            <FileSpreadsheet className="h-4 w-4 mr-1" />
            Upload CSV
          </Button>
          <input
            ref={csvFileRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={handleCsvFile}
            data-testid="input-csv-file"
          />

          <Button
            variant="outline"
            onClick={() => docFileRef.current?.click()}
            disabled={docExtractMutation.isPending}
            data-testid="button-upload-doc"
          >
            {docExtractMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <FileText className="h-4 w-4 mr-1" />
            )}
            {docExtractMutation.isPending ? "Reading…" : "Upload PDF / Doc"}
            <Sparkles className="h-3 w-3 ml-1 opacity-70" />
          </Button>
          <input
            ref={docFileRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
            className="hidden"
            onChange={handleDocFile}
            data-testid="input-doc-file"
          />
        </div>

        <p className="text-xs text-muted-foreground" data-testid="text-doc-hint">
          PDF and Word documents (.pdf, .docx) are read by AI to extract a structured program. Review the parsed result before importing.
        </p>

        <Textarea
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            setParsedProgram(null);
            setParseError(null);
          }}
          placeholder={`Paste JSON here...\n\n{\n  "name": "My Program",\n  "description": "Description",\n  "daysPerWeek": 4,\n  "totalWeeks": 8,\n  "type": "custom",\n  "workouts": [\n    {\n      "dayNumber": 1,\n      "dayLabel": "Upper Body",\n      "exercises": [\n        { "name": "Bench Press", "muscleGroup": "Chest", "equipment": "Barbell", "sets": 4, "reps": "8-10", "rpe": 7.5, "restTime": "3min", "notes": "" }\n      ]\n    }\n  ]\n}`}
          className="min-h-[200px] font-mono text-xs"
          data-testid="textarea-json-input"
        />

        {parseError && (
          <p className="text-sm text-destructive" data-testid="text-parse-error">
            {parseError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={handlePreview}
            disabled={!jsonText.trim()}
            data-testid="button-preview"
          >
            <Eye className="h-4 w-4 mr-1" />
            Preview
          </Button>

          <Button
            onClick={handleImport}
            disabled={!parsedProgram || importMutation.isPending}
            data-testid="button-import"
          >
            {importMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-1" />
            )}
            Import Program
          </Button>
        </div>

        {parsedProgram && (
          <Card data-testid="card-preview">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-lg" data-testid="text-preview-name">
                {parsedProgram.name}
              </CardTitle>
              <Badge variant="secondary" data-testid="badge-preview-type">
                {parsedProgram.type}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              {parsedProgram.description && (
                <p className="text-sm text-muted-foreground" data-testid="text-preview-description">
                  {parsedProgram.description}
                </p>
              )}
              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1" data-testid="text-preview-weeks">
                  <Calendar className="h-3 w-3" />
                  {parsedProgram.totalWeeks} weeks
                </span>
                <span className="flex items-center gap-1" data-testid="text-preview-days">
                  <Calendar className="h-3 w-3" />
                  {parsedProgram.daysPerWeek}x/week
                </span>
                <span className="flex items-center gap-1" data-testid="text-preview-exercises">
                  <Dumbbell className="h-3 w-3" />
                  {totalExercises} exercises
                </span>
              </div>

              <div className="space-y-3 pt-2">
                {parsedProgram.workouts.map((workout, wi) => (
                  <div key={wi} data-testid={`card-preview-day-${wi}`}>
                    <h4 className="text-sm font-semibold mb-1">
                      Day {workout.dayNumber}: {workout.dayLabel}
                    </h4>
                    <div className="space-y-1">
                      {workout.exercises.map((ex, ei) => (
                        <div
                          key={ei}
                          className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
                          data-testid={`text-preview-exercise-${wi}-${ei}`}
                        >
                          <span className="font-medium text-foreground">{ex.name}</span>
                          <span>-</span>
                          <span>{ex.sets}x{ex.reps}</span>
                          {ex.rpe && <span>@RPE {ex.rpe}</span>}
                          {ex.equipment && (
                            <Badge variant="secondary" className="text-[10px]">
                              {ex.equipment}
                            </Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="pt-4 space-y-2">
            <h3 className="text-sm font-semibold">CSV Format</h3>
            <p className="text-xs text-muted-foreground">
              Each row represents one exercise. Required columns: day_number, day_label, exercise_name
            </p>
            <pre className="text-[10px] text-muted-foreground bg-muted/50 rounded-md p-2 overflow-x-auto">
{`day_number,day_label,exercise_name,muscle_group,equipment,sets,reps,rpe,rest_time,notes
1,Upper Body,Bench Press,Chest,Barbell,4,8-10,7.5,3min,
1,Upper Body,Barbell Row,Back,Barbell,4,8-10,7.5,3min,
2,Lower Body,Squat,Quads,Barbell,4,6-8,8,3min,`}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
