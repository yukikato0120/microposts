class MindMap < ActiveRecord::Base
  validates :title, presence: true

  def nodes
    return default_nodes if nodes_data.blank?
    JSON.parse(nodes_data)
  rescue JSON::ParserError
    default_nodes
  end

  def nodes=(data)
    self.nodes_data = data.to_json
  end

  private

  def default_nodes
    [{ 'id' => 'root', 'text' => title, 'x' => 0, 'y' => 0, 'parent_id' => nil, 'color' => '#4a90d9' }]
  end
end
