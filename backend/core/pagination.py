from rest_framework.pagination import PageNumberPagination


class StandardResultsSetPagination(PageNumberPagination):
    """Paginación pro: page & page_size."""

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500
