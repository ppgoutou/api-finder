package common

import (
	"net/netip"
	"strings"

	"github.com/gin-gonic/gin"
)

// cloudflareRanges are the addresses Cloudflare connects from
// (https://www.cloudflare.com/ips/).
var cloudflareRanges = func() []netip.Prefix {
	ranges := []string{
		"173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
		"141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
		"197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
		"104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
		"2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
		"2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
	}
	prefixes := make([]netip.Prefix, 0, len(ranges))
	for _, r := range ranges {
		prefixes = append(prefixes, netip.MustParsePrefix(r))
	}
	return prefixes
}()

// VisitorIP returns the address a visitor connects from, for limits that
// count people rather than connections. Behind Cloudflare, gin sees a
// Cloudflare edge address, so a request that came from one uses the
// CF-Connecting-IP header Cloudflare sets instead. An IPv6 address is cut to
// its /64, the block one subscriber usually gets.
func VisitorIP(c *gin.Context) string {
	ip := c.ClientIP()
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return ip
	}
	addr = addr.Unmap()
	for _, prefix := range cloudflareRanges {
		if !prefix.Contains(addr) {
			continue
		}
		if real, err := netip.ParseAddr(strings.TrimSpace(c.GetHeader("CF-Connecting-IP"))); err == nil {
			addr = real.Unmap()
		}
		break
	}
	if addr.Is6() {
		block, _ := addr.Prefix(64)
		return block.String()
	}
	return addr.String()
}

// VisitorCountry returns the two-letter country Cloudflare places the visitor
// in (CF-IPCountry), or "" when the request did not come through Cloudflare or
// Cloudflare could not tell (XX). Tor exits come back as T1.
func VisitorCountry(c *gin.Context) string {
	country := strings.ToUpper(strings.TrimSpace(c.GetHeader("CF-IPCountry")))
	if len(country) != 2 || country == "XX" {
		return ""
	}
	for _, r := range country {
		if (r < 'A' || r > 'Z') && (r < '0' || r > '9') {
			return ""
		}
	}
	return country
}
