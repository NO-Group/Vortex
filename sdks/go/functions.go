package vortex

import (
	"context"
	"net/url"
)

type FunctionService struct{ c *Client }

type Function struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Language    string `json:"language"`
	Size        int    `json:"size"`
	CreatedAt   string `json:"createdAt"`
}

// Deploy deploys a new function to the Vortex edge runtime.
func (f *FunctionService) Deploy(ctx context.Context, name, language, code string, description string) (*Function, error) {
	var fn Function
	body := map[string]interface{}{
		"name":        name,
		"language":    language,
		"code":        code,
		"description": description,
	}
	err := f.c.request(ctx, "POST", "/v1/functions", body, &fn)
	return &fn, err
}

// List returns all deployed functions.
func (f *FunctionService) List(ctx context.Context) ([]Function, error) {
	var resp struct {
		Functions []Function `json:"functions"`
	}
	err := f.c.request(ctx, "GET", "/v1/functions", nil, &resp)
	return resp.Functions, err
}

// Invoke calls a deployed function with the given data payload.
func (f *FunctionService) Invoke(ctx context.Context, name string, data map[string]interface{}) (map[string]interface{}, error) {
	var result map[string]interface{}
	err := f.c.request(ctx, "POST", "/functions/"+name, data, &result)
	return result, err
}

// Get returns a single function by name.
func (f *FunctionService) Get(ctx context.Context, name string) (*Function, error) {
	var fn Function
	err := f.c.request(ctx, "GET", "/v1/functions/"+name, nil, &fn)
	return &fn, err
}

// Delete removes a function by name.
func (f *FunctionService) Delete(ctx context.Context, name string) error {
	return f.c.request(ctx, "DELETE", "/v1/functions/"+name, nil, nil)
}

type FunctionMetrics struct {
	Buckets map[string]struct {
		Count      int     `json:"count"`
		P50        float64 `json:"p50"`
		P95        float64 `json:"p95"`
		P99        float64 `json:"p99"`
		ColdStarts int     `json:"coldStarts"`
	} `json:"buckets"`
	Recent []struct {
		Function  string  `json:"function"`
		DurationMs float64 `json:"durationMs"`
		ColdStart bool    `json:"coldStart"`
	} `json:"recent"`
}

func (f *FunctionService) Metrics(ctx context.Context, name string) (*FunctionMetrics, error) {
	q := ""
	if name != "" { q = "?name=" + url.QueryEscape(name) }
	var m FunctionMetrics
	err := f.c.request(ctx, "GET", "/v1/functions/metrics"+q, nil, &m)
	return &m, err
}
