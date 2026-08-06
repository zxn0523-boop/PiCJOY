const { RESULT_ISSUES, trackEvent } = require("./telemetry");

const RATING_OPTIONS = [1, 2, 3, 4, 5];

function feedbackData() {
  return {
    ratingOptions: RATING_OPTIONS,
    resultIssues: RESULT_ISSUES,
    resultRating: 0,
    resultIssue: "",
  };
}

function eventDetails(page, mode, properties) {
  return {
    mode,
    taskId: page.data.resultTaskId || null,
    rootTaskId: page.data.resultRootTaskId || page.data.resultTaskId || null,
    properties: {
      revision_no: Number(page.data.revisionNo) || 0,
      ...properties,
    },
  };
}

function rateResult(page, event, mode) {
  const rating = Number(event.currentTarget.dataset.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
  page.setData({
    resultRating: rating,
    resultIssue: rating >= 4 ? "" : page.data.resultIssue,
  });
  trackEvent("result_rated", eventDetails(page, mode, { rating }));
}

function selectResultIssue(page, event, mode) {
  const issue = event.currentTarget.dataset.id;
  if (!RESULT_ISSUES.some((item) => item.id === issue)) return;
  page.setData({ resultIssue: issue });
  trackEvent("result_issue_selected", eventDetails(page, mode, {
    rating: Number(page.data.resultRating) || undefined,
    issue_category: issue,
  }));
}

module.exports = {
  feedbackData,
  rateResult,
  selectResultIssue,
};
