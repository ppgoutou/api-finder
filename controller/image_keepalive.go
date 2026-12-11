package controller

import (
	"bufio"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/gin-gonic/gin"
)

const (
	// imageKeepAliveDelay is how long an image request may go without any
	// reply byte before the keepalive starts. The site's proxy (Cloudflare)
	// gives up after 100 seconds without a response, while the order keeps
	// running and is charged.
	imageKeepAliveDelay = 30 * time.Second
	// imageKeepAliveInterval is how often a space is sent after that.
	imageKeepAliveInterval = 15 * time.Second
)

// imageKeepAliveWriter keeps a long synchronous image request open through
// proxies that drop a request with no response for too long. Once armed, if
// the handler has not started its reply within the delay, it sends status
// 200 with a JSON content type and then a space every interval; JSON allows
// leading whitespace, so the reply that follows still parses. From then on
// the status is fixed at 200 and an error reply arrives as its JSON error
// body. Unarmed, it passes everything straight through.
//
// The keepalive runs on its own goroutine, so once armed the handler writes
// its headers into a separate map that is copied to the real one under the
// lock when its reply starts.
type imageKeepAliveWriter struct {
	gin.ResponseWriter
	mu            sync.Mutex
	armed         bool
	committed     bool
	finished      bool
	handlerHeader http.Header
	stop          chan struct{}
}

// KeepImageResponseAlive wraps the response of an image route so the task
// plugin image handler can keep it alive while the order runs. It must run
// before any middleware that buffers the reply, so the spaces reach the
// client.
func KeepImageResponseAlive(c *gin.Context) {
	writer := &imageKeepAliveWriter{ResponseWriter: c.Writer, stop: make(chan struct{})}
	c.Writer = writer
	common.SetContextKey(c, constant.ContextKeyImageKeepAlive, writer)
	defer func() {
		writer.mu.Lock()
		writer.finished = true
		writer.mu.Unlock()
		close(writer.stop)
		c.Writer = writer.ResponseWriter
	}()
	c.Next()
}

// armImageKeepAlive starts the keepalive of the request's image route, if it
// has one.
func armImageKeepAlive(c *gin.Context, delay, interval time.Duration) {
	writer, ok := common.GetContextKeyType[*imageKeepAliveWriter](c, constant.ContextKeyImageKeepAlive)
	if !ok || writer == nil {
		return
	}
	writer.mu.Lock()
	if writer.armed || writer.finished {
		writer.mu.Unlock()
		return
	}
	writer.armed = true
	writer.handlerHeader = writer.ResponseWriter.Header().Clone()
	writer.mu.Unlock()
	go writer.keepAlive(delay, interval)
}

func (w *imageKeepAliveWriter) keepAlive(delay, interval time.Duration) {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	for {
		select {
		case <-w.stop:
			return
		case <-timer.C:
		}
		if !w.sendSpace() {
			return
		}
		timer.Reset(interval)
	}
}

func (w *imageKeepAliveWriter) sendSpace() bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.finished {
		return false
	}
	if !w.committed {
		header := w.ResponseWriter.Header()
		header.Set("Content-Type", "application/json; charset=utf-8")
		header.Del("Content-Length")
		w.ResponseWriter.WriteHeader(http.StatusOK)
		w.committed = true
	}
	if _, err := w.ResponseWriter.Write([]byte(" ")); err != nil {
		return false
	}
	w.ResponseWriter.Flush()
	return true
}

// startReply stops the keepalive and hands the handler's headers over. The
// caller holds the lock.
func (w *imageKeepAliveWriter) startReply() {
	if !w.armed || w.finished {
		return
	}
	w.finished = true
	if w.committed {
		return
	}
	header := w.ResponseWriter.Header()
	for key := range header {
		if _, kept := w.handlerHeader[key]; !kept {
			header.Del(key)
		}
	}
	for key, values := range w.handlerHeader {
		header[key] = values
	}
}

func (w *imageKeepAliveWriter) Header() http.Header {
	w.mu.Lock()
	defer w.mu.Unlock()
	// Once the reply has started the keepalive is over, and gin may still set
	// headers between WriteHeader and the first Write.
	if w.armed && !w.finished {
		return w.handlerHeader
	}
	return w.ResponseWriter.Header()
}

func (w *imageKeepAliveWriter) WriteHeader(code int) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.startReply()
	if w.committed {
		return
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *imageKeepAliveWriter) WriteHeaderNow() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.startReply()
	if w.committed {
		return
	}
	w.ResponseWriter.WriteHeaderNow()
}

func (w *imageKeepAliveWriter) Write(data []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.startReply()
	return w.ResponseWriter.Write(data)
}

func (w *imageKeepAliveWriter) WriteString(s string) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.startReply()
	return w.ResponseWriter.WriteString(s)
}

func (w *imageKeepAliveWriter) Flush() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.startReply()
	w.ResponseWriter.Flush()
}

func (w *imageKeepAliveWriter) Status() int {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.committed {
		return http.StatusOK
	}
	return w.ResponseWriter.Status()
}

func (w *imageKeepAliveWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.startReply()
	return w.ResponseWriter.Hijack()
}
