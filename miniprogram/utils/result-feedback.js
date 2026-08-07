const { RESULT_ISSUES, trackEvent } = require("./telemetry");

const RATING_OPTIONS = [1, 2, 3, 4, 5];

function outcomeForRating(rating) {
  if (rating >= 4) return "usable";
  if (rating === 3) return "needs_adjustment";
  return "unusable";
}

function feedbackData() {
  return {
    ratingOptions: RATING_OPTIONS,
    resultIssues: RESULT_ISSUES.map((item) => ({ ...item, selected: false })),
    resultRating: 0,
    resultIssueIds: [],
  };
}

function eventDetails(page, mode, properties) {
  return {
    mode,
    taskId: page.data.resultTaskId || null,
    rootTaskId: page.data.resultRootTaskId || page.data.resultTaskId || null,
    properties: {
      revision_no: Number(page.data.revisionNo) || 0,
      wan_target: page.data.wanModelIds?.[page.data.modelIndex],
      ...properties,
    },
  };
}

function rateResult(page, event, mode) {
  const rating = Number(event.currentTarget.dataset.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
  const resetIssues = rating >= 4;
  page.setData({
    resultRating: rating,
    resultIssueIds: resetIssues ? [] : page.data.resultIssueIds,
    resultIssues: resetIssues
      ? page.data.resultIssues.map((item) => ({ ...item, selected: false }))
      : page.data.resultIssues,
  });
  trackEvent("result_rated", eventDetails(page, mode, {
    rating,
    rating_outcome: outcomeForRating(rating),
  }));
}

function selectResultIssue(page, event, mode) {
  const issue = event.currentTarget.dataset.id;
  if (!RESULT_ISSUES.some((item) => item.id === issue)) return;
  const selected = !(page.data.resultIssueIds || []).includes(issue);
  const issueIds = selected
    ? [...(page.data.resultIssueIds || []), issue]
    : (page.data.resultIssueIds || []).filter((id) => id !== issue);
  page.setData({
    resultIssueIds: issueIds,
    resultIssues: page.data.resultIssues.map((item) => (
      item.id === issue ? { ...item, selected } : item
    )),
  });
  trackEvent("result_issue_toggled", eventDetails(page, mode, {
    rating: Number(page.data.resultRating) || undefined,
    issue_category: issue,
    issue_categories: issueIds,
    issue_selected: selected,
  }));
}

module.exports = {
  feedbackData,
  rateResult,
  selectResultIssue,
};
