package dto

type ChannelPinSource string

const (
	PinSourceToken      ChannelPinSource = "token"       // Rank 0, highest
	PinSourceOriginTask ChannelPinSource = "origin_task" // Rank 10
)

const (
	PinRankToken      = 0
	PinRankOriginTask = 10
)

type PinRetryMode int

const (
	PinRetrySameChannel PinRetryMode = iota
	PinRetrySingleAttempt
)

func (m PinRetryMode) Stricter(other PinRetryMode) PinRetryMode {
	if m == PinRetrySingleAttempt || other == PinRetrySingleAttempt {
		return PinRetrySingleAttempt
	}
	return PinRetrySameChannel
}

type ChannelPin struct {
	ChannelId int
	Source    ChannelPinSource
	Rank      int
	RetryMode PinRetryMode
}

type ChannelFilterKind string

const (
	FilterRequestPath        ChannelFilterKind = "request_path"
	FilterTaskPluginIdentity ChannelFilterKind = "task_plugin_identity"
	FilterResponsesWebSocket ChannelFilterKind = "responses_websocket"
	// FilterModelBreaker keeps a request off the channels where its model is
	// paused for being out of stock upstream.
	FilterModelBreaker ChannelFilterKind = "model_breaker"
	// FilterLineRejected keeps a task request off the lines whose plugin
	// already refused it, so it moves on to another supplier's line.
	FilterLineRejected ChannelFilterKind = "line_rejected"
	// FilterRouteMargin keeps a routed model's request off the lines that
	// would earn less than the minimum margin on it.
	FilterRouteMargin ChannelFilterKind = "route_margin"
	// FilterRouteUsage removes no channel: it carries the request's usage
	// facts, so a cost-first route ranks its lines by what this request
	// costs on each of them.
	FilterRouteUsage ChannelFilterKind = "route_usage"
	// FilterRouteDraw removes no channel: it carries the request's random
	// draw, which sends a share of a route's requests to a backup line first.
	FilterRouteDraw ChannelFilterKind = "route_draw"
	// FilterRouteTried removes no channel: it carries a channel the request
	// was already sent to, so a route retries on another line while one is
	// left and only then goes back to a tried one.
	FilterRouteTried ChannelFilterKind = "route_tried"
	// FilterUpstreamWallet keeps a request off the lines whose supplier
	// wallet is low or empty, while another line can take it.
	FilterUpstreamWallet ChannelFilterKind = "upstream_wallet"
)

type ChannelFilter struct {
	Kind                   ChannelFilterKind
	RequestPath            string
	TaskPluginKey          string
	TaskPluginKeys         []string
	TaskPluginChannelTypes []int
	ExcludedChannelIds     []int
	RouteUsage             map[string]any
	RouteDraw              float64
	TriedChannelId         int
}

type ChannelConstraints struct {
	Pins    []ChannelPin
	Filters []ChannelFilter
}

func (cc *ChannelConstraints) AddPin(p ChannelPin) {
	if cc == nil {
		return
	}
	cc.Pins = append(cc.Pins, p)
}

func (cc *ChannelConstraints) AddFilter(f ChannelFilter) {
	if cc == nil {
		return
	}
	cc.Filters = append(cc.Filters, f)
}

// ResolvedPin returns the winning pin after priority resolution.
// Lowest Rank wins. Pins that name the same channel are merged (stricter RetryMode).
// overridden lists pins that lost to a different channel (for warn logging).
func (cc *ChannelConstraints) ResolvedPin() (ChannelPin, bool, []ChannelPin) {
	if cc == nil || len(cc.Pins) == 0 {
		return ChannelPin{}, false, nil
	}

	merged := make(map[int]ChannelPin, len(cc.Pins))
	order := make([]int, 0, len(cc.Pins))
	for _, pin := range cc.Pins {
		existing, seen := merged[pin.ChannelId]
		if !seen {
			merged[pin.ChannelId] = pin
			order = append(order, pin.ChannelId)
			continue
		}
		existing.RetryMode = existing.RetryMode.Stricter(pin.RetryMode)
		if pin.Rank < existing.Rank {
			existing.Rank = pin.Rank
			existing.Source = pin.Source
		}
		merged[pin.ChannelId] = existing
	}

	winner := merged[order[0]]
	for _, channelID := range order[1:] {
		candidate := merged[channelID]
		if candidate.Rank < winner.Rank {
			winner = candidate
		}
	}

	var overridden []ChannelPin
	for _, channelID := range order {
		candidate := merged[channelID]
		if candidate.ChannelId != winner.ChannelId {
			overridden = append(overridden, candidate)
		}
	}
	return winner, true, overridden
}

func (cc *ChannelConstraints) SuppressesRetry() bool {
	pin, found, _ := cc.ResolvedPin()
	return found && pin.RetryMode == PinRetrySingleAttempt
}
