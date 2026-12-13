package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// Only short catalog operations use these two slots. File dialogs, downloads,
// assistant calls and GPU jobs retain their own process lifetime.
const catalogTimeout = time.Minute

type catalogProcess struct {
	cmd    *exec.Cmd
	input  io.WriteCloser
	stdout io.ReadCloser
	output *bufio.Reader
}

var catalogSlots = make(chan struct{}, 2)
var idleCatalog = make(chan *catalogProcess, cap(catalogSlots))

// Large scans can run for longer than the interactive request budget on a new library.
// Keep their interpreters and caches separate so marking or saving never waits for a scan.
var indexSlots = make(chan struct{}, 2)
var idleIndex = make(chan *catalogProcess, cap(indexSlots))

func startCatalogProcess() (*catalogProcess, error) {
	cmd := exec.Command(python, filepath.Join(root, "backend", "studio.py"), "serve")
	cmd.Stderr = os.Stderr
	cmd.Env = append(os.Environ(), "PYTHONIOENCODING=utf-8")
	input, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		input.Close()
		return nil, err
	}
	if err = cmd.Start(); err != nil {
		input.Close()
		out.Close()
		return nil, err
	}
	return &catalogProcess{cmd: cmd, input: input, stdout: out, output: bufio.NewReader(out)}, nil
}

func callCatalog(ctx context.Context, op string, payload []byte) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, catalogTimeout)
	defer cancel()
	return callPooled(ctx, op, payload, catalogSlots, idleCatalog)
}

func callPooled(ctx context.Context, op string, payload []byte, slots chan struct{}, idle chan *catalogProcess) ([]byte, error) {
	message, err := json.Marshal(struct {
		Op      string          `json:"op"`
		Payload json.RawMessage `json:"payload"`
	}{op, payload})
	if err != nil {
		return nil, err
	}
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case slots <- struct{}{}:
	}
	var worker *catalogProcess
	select {
	case worker = <-idle:
	default:
	}
	defer func() {
		if worker != nil {
			idle <- worker
		}
		<-slots
	}()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if worker == nil {
		worker, err = startCatalogProcess()
		if err != nil {
			return nil, err
		}
	}
	// Interrupt both pipe operations. Wait for the callback before recycling a slot.
	interrupted := make(chan struct{})
	stop := context.AfterFunc(ctx, func() {
		_ = worker.cmd.Process.Kill()
		_ = worker.stdout.Close()
		_ = worker.input.Close()
		close(interrupted)
	})
	var response []byte
	if _, err = worker.input.Write(append(message, '\n')); err == nil {
		response, err = worker.output.ReadBytes('\n')
	}
	if !stop() {
		<-interrupted
		err = ctx.Err()
	} else if err == nil {
		switch response[0] {
		case '+':
			return response[1:], nil
		case '-':
			return response[1:], errors.New("catalog operation failed")
		}
		err = errors.New("invalid catalog reply")
	}
	// A write may have committed before the reply was lost. Discard, never replay.
	_ = worker.cmd.Process.Kill()
	_ = worker.input.Close()
	_ = worker.cmd.Wait()
	worker = nil
	return nil, fmt.Errorf("catalog process disconnected: %w", err)
}

func callPython(ctx context.Context, op, desktopOp string, body []byte) ([]byte, error) {
	switch op {
	case "character", "review", "template", "evaluation":
		return callCatalog(ctx, op, body)
	case "desktop":
		switch desktopOp {
		case "loras", "references":
			return callPooled(ctx, op, body, indexSlots, idleIndex)
		case "meta":
			// Organizing a weight can hash the installed library and fetch aliases.
			var fields struct {
				Kind  string
				Patch struct{ Organized bool }
			}
			if err := json.Unmarshal(body, &fields); err == nil && fields.Kind == "lora" && fields.Patch.Organized {
				break
			}
			return callCatalog(ctx, op, body)
		case "state", "jobGraph", "cull", "cullBatch", "catalogVersions", "hardware", "checkpoints", "flowList":
			return callCatalog(ctx, op, body)
		}
	}
	cmd := exec.Command(python, filepath.Join(root, "backend", "studio.py"), op)
	if op == "pickReference" {
		cmd = exec.CommandContext(ctx, python, filepath.Join(root, "backend", "studio.py"), op)
	}
	cmd.Stdin = bytes.NewReader(body)
	return cmd.Output()
}
