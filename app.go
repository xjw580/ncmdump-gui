package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"git.taurusxin.com/taurusxin/ncmdump-go/ncmcrypt"
	"git.taurusxin.com/taurusxin/ncmdump-gui/utils"
)

// App struct
type App struct {
	ctx context.Context
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

// select files to dump
func (a *App) SelectFiles() []string {
	selection, err := wailsRuntime.OpenMultipleFilesDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title: "请选择文件",
		Filters: []wailsRuntime.FileFilter{
			{
				DisplayName: "NCM Files",
				Pattern:     "*.ncm",
			},
		},
	})
	if err != nil {
		return []string{}
	}
	return selection
}

func (a *App) SelectFolder() string {
	folder, err := wailsRuntime.OpenDirectoryDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title: "请选择保存目录",
	})
	if err != nil {
		return ""
	}
	return folder
}

func (a *App) SelectFilesFromFolder(ext string) []string {
	folder, err := wailsRuntime.OpenDirectoryDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title: "请选择文件夹",
	})
	if err != nil {
		return []string{}
	} else {
		files, err := utils.ListFilesFromFolder(folder, ext)
		if err != nil {
			return []string{}
		}
		return files
	}
}

// OpenFileLocation opens the file location in the system file manager
func (a *App) OpenFileLocation(filePath string) error {
	var cmd *exec.Cmd

	switch runtime.GOOS {
	case "windows":
		// 使用 explorer /select,<filepath> 打开并选中文件
		cmd = exec.Command("explorer", "/select,", filePath)
	case "darwin":
		// macOS 使用 open -R
		cmd = exec.Command("open", "-R", filePath)
	case "linux":
		// Linux 使用 xdg-open 打开文件所在目录
		dir := filepath.Dir(filePath)
		cmd = exec.Command("xdg-open", dir)
	default:
		return nil
	}

	return cmd.Start()
}

type Status = string

const (
	Pending    Status = "pending"
	Processing Status = "processing"
	Done       Status = "done"
	Error      Status = "error"
	Skipped    Status = "skipped"
)

type NcmFile struct {
	Name   string
	Status Status
}

// check if output file already exists
func checkOutputFileExists(ncmFilePath string, savePath string) bool {
	var outputDir string
	var baseName string

	// Determine output directory
	if savePath == "" {
		// Use original file directory
		outputDir = filepath.Dir(ncmFilePath)
	} else {
		// Use custom save path
		outputDir = savePath
	}

	// Get base filename without .ncm extension
	baseName = strings.TrimSuffix(filepath.Base(ncmFilePath), ".ncm")

	// Check for common audio formats
	extensions := []string{".mp3", ".flac", ".wav", ".m4a"}
	for _, ext := range extensions {
		outputPath := filepath.Join(outputDir, baseName+ext)
		if _, err := os.Stat(outputPath); err == nil {
			return true // File exists
		}
	}

	return false
}

// process single file
func (a *App) processFile(file string, index int, savePath string) {
	// Check if output file already exists
	if checkOutputFileExists(file, savePath) {
		wailsRuntime.EventsEmit(a.ctx, "file-status-changed", index, Skipped)
		return
	}

	wailsRuntime.EventsEmit(a.ctx, "file-status-changed", index, Processing)
	ncm, err := ncmcrypt.NewNeteaseCloudMusic(file)
	if err != nil {
		wailsRuntime.EventsEmit(a.ctx, "file-status-changed", index, Error)
		return
	}
	dumpResult, err := ncm.Dump(savePath)
	if err != nil {
		wailsRuntime.EventsEmit(a.ctx, "file-status-changed", index, Error)
		return
	}
	if dumpResult {
		_, err := ncm.FixMetadata(true)
		if err != nil {
			wailsRuntime.EventsEmit(a.ctx, "file-status-changed", index, Error)
			return
		}
		wailsRuntime.EventsEmit(a.ctx, "file-status-changed", index, Done)
	}
}

// process files with worker pool to control concurrency
func (a *App) ProcessFiles(files []NcmFile, savePath string, maxWorkers int) {
	// Default to 3 workers if not specified or invalid
	if maxWorkers <= 0 {
		maxWorkers = 3
	}

	// Create task queue
	type task struct {
		file  string
		index int
	}
	tasks := make(chan task, len(files))

	// Fill task queue with pending files
	for index, file := range files {
		if file.Status == Pending {
			tasks <- task{file: file.Name, index: index}
		}
	}
	close(tasks)

	// Start worker pool
	var wg sync.WaitGroup
	for i := 0; i < maxWorkers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for t := range tasks {
				a.processFile(t.file, t.index, savePath)
			}
		}()
	}

	// Wait for all workers to complete
	wg.Wait()
}
